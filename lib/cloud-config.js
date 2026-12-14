// 填上 Supabase 项目的 URL 和 anon（publishable）key 后，“我的”页面就会出现登录和同步。
// anon key 本来就是给浏览器用的公开 key，数据安全靠 cloud/schema.sql 里的行级权限。
window.CLOUD = { url: '', anonKey: '' };
