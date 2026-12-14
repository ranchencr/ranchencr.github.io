// 收款回调（原型，未部署）：Paddle 订阅事件 → entitlements 表。
// 部署：supabase functions deploy billing-webhook --no-verify-jwt
// 密钥：PADDLE_WEBHOOK_SECRET（Paddle 后台 Notifications 里生成），SUPABASE_SERVICE_ROLE_KEY 平台自带。
// 网页结账时用 Paddle.js 传 customData: { user_id }，这里靠它把付款和账号对上。
// App Store 内购以后另加一段：校验 App Store Server Notifications V2 的 JWS，source = 'apple'。
import { createClient } from "npm:@supabase/supabase-js@2";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

async function paddleOk(raw: string, header: string | null): Promise<boolean> {
  // Paddle-Signature: ts=1700000000;h1=<hex hmac-sha256 of "ts:raw">
  if (!header) return false;
  const p = Object.fromEntries(header.split(";").map((kv) => kv.split("=")));
  if (!p.ts || !p.h1 || Math.abs(Date.now() / 1000 - Number(p.ts)) > 300) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(Deno.env.get("PADDLE_WEBHOOK_SECRET")!),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${p.ts}:${raw}`));
  const hex = [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return hex === p.h1;
}

Deno.serve(async (req) => {
  const raw = await req.text();
  if (!(await paddleOk(raw, req.headers.get("Paddle-Signature")))) return new Response("bad signature", { status: 401 });
  const ev = JSON.parse(raw);
  if (!String(ev.event_type).startsWith("subscription.")) return new Response("ignored");
  const s = ev.data, uid = s.custom_data?.user_id;
  if (!uid) return new Response("no user", { status: 200 });
  const status = ({ active: "active", trialing: "trialing", past_due: "past_due" } as Record<string, string>)[s.status] ?? "canceled";
  const { error } = await db.from("entitlements").upsert({
    user_id: uid, plan: "pro", source: "paddle", external_id: s.id, status,
    current_period_end: s.current_billing_period?.ends_at ?? null, updated_at: new Date().toISOString(),
  });
  return new Response(error ? error.message : "ok", { status: error ? 500 : 200 });
});
