# Meta App Review pack (App ID 986888160411757)

Order of work: 1) Business Verification with the company papers, 2) Data Use Checkup, 3) submit all permissions below in one App Review, with a screencast for each.

## App settings to have ready
- Privacy policy URL: https://<root-domain>/t-platform/privacy
- Data deletion instructions URL: https://<root-domain>/t-platform/delete-account (has a Facebook/Instagram/WhatsApp section)
- OAuth redirect: https://<root-domain>/api/v1/chat/meta/callback
- Webhook: https://<root-domain>/api/v1/chat/meta/webhook (fields: messages, feed, comments; WhatsApp: messages)
- Login configuration id in use: 1691597472383216
- Graph version: v24.0 (code default after commit fe2d2ef7; v21.0 retires 2027-01-21)

## Permissions: use text and what the screencast must show
Login flow shown in every video: Dashboard → AI → Channels → "Connect with Facebook" → choose Page/IG/WhatsApp.

| Permission | Use text (paste) | Screencast |
|---|---|---|
| pages_show_list | We list the Pages the shop owner manages so they choose which Page to connect. | Login, Page picker. |
| pages_manage_metadata | We subscribe the chosen Page to our webhook so customer messages and comments reach the shop's inbox. | Connect a Page; inbox then receives a test message. |
| pages_messaging | The shop's AI/staff replies to customers who message the Page on Messenger. | Customer message → reply from dashboard inbox shows in Messenger. |
| pages_read_engagement | We read the Page's posts and the post a comment belongs to, to answer comments and to import products from the Page. | "Build shop from Facebook" import; a comment shows its post. |
| pages_read_user_content | We read comments customers write on the Page's posts so the shop can reply. | Comment left on a post appears in dashboard Comments. |
| pages_manage_engagement | We reply publicly to customer comments on behalf of the shop. | Reply from Comments screen appears under the comment. |
| pages_manage_posts | The shop schedules or publishes product posts, photos and videos/reels to its own Page. | Marketing → create post → published on the Page. |
| instagram_basic | We read the connected Instagram professional account's profile and media to import products and show comments. | Connect IG; import from Instagram. |
| instagram_manage_comments | We reply to customer comments on the shop's Instagram posts. | Reply from Comments screen appears on IG. |
| instagram_manage_messages | The shop answers Instagram DMs from the dashboard inbox. | IG DM → reply from inbox. |
| instagram_content_publish | The shop publishes product images and Reels to its own Instagram account. | Marketing → post/reel → appears on IG. |
| business_management | We read the owner's Business portfolio to find their WhatsApp Business Account, phone numbers and product catalogs. | Connect WhatsApp/Catalog pickers. |
| whatsapp_business_management | We read the WhatsApp Business Account and phone number the shop connects. | WhatsApp connect screen. |
| whatsapp_business_messaging | The shop and its AI reply to customers on the shop's own WhatsApp number. | Customer message → reply. |
| catalog_management | We create/sync the shop's product catalog (Commerce Manager) so products appear in Facebook/Instagram Shop. | Channels → Meta catalog → products appear in Commerce Manager. |
| ads_management | The shop creates paused ad campaigns for its products from the dashboard and turns them on or off. | Marketing → Ads → create → shows in Ads Manager (paused). |
| ads_read | We show the campaign's results (reach, clicks, spend) in the dashboard. | Campaign results screen. |

Not requested (not used): instagram_manage_insights, read_insights, leads_retrieval. Add instagram_manage_insights + read_insights only if reel/post analytics are built.

## Before recording (not verified live yet)
Meta publishing (FB/IG/reels), ads and catalog paths have never been run against live Meta. Run each once with a test Page/IG/ad account (the app admin/tester roles work before approval) and fix anything that fails BEFORE recording.

## Unofficial automation
The unofficial Instagram/Facebook bridges (cookie/password sessions, hand-style sending, prospects) were removed from the code in this branch, with migration V154 deleting the stored logins. Redeploy and remove the `ig-bridge` and `fb-bridge` containers and volumes on the server before applying. The WhatsApp own-number mode (Evolution API) is a separate feature and was not touched.
