# Red Duck Control Center — STAGING / HOLD
เว็บลูกค้ายังไม่โหลด client.js และไม่ส่งสถิติจริง
Dashboard: https://jilapot-cloud.github.io/b-economic-intelligence/red-duck/control-center/
Cloudflare: https://dash.cloudflare.com/
## ตั้งค่า
1. สร้างบัญชี Cloudflare Free; คงแผน Free
2. สร้าง D1 red-duck-stats รัน schema.sql ใน D1 console
3. สร้าง Worker ใช้ worker.js เพิ่ม D1 binding ชื่อ DB
4. เพิ่ม secret ADMIN_TOKEN สุ่มด้วย CSPRNG อย่างน้อย 32 bytes (64 hex characters); ห้าม commit หรือส่งในแชต
5. ตั้ง cron trigger วันละครั้งเพื่อลบข้อมูลเก่ากว่า 90 วัน
6. ตรวจ logging ไม่บันทึก request bodies/headers
7. Deploy แล้วกรอก URL workers.dev และ secret ใน dashboard
8. ก่อนเปิดรับจริง ตั้ง rate limit/anti-abuse สำหรับ public endpoints, ตรวจ quota, auth, CORS, D1, ลบข้อมูล และทดสอบ iPhone/Android; Origin ไม่ใช่ระบบป้องกัน bot
9. หลังผ่าน gate เท่านั้น: โหลด client.js ในเว็บหลัก เรียก configure(URL) เพิ่ม consentUI และ feedbackUI ใน settings; event เฉพาะ save สำเร็จ, voice final สำเร็จ/ผิดพลาด และแก้หมวด; heartbeat เฉพาะหน้าเปิดและยินยอม. ทดสอบว่าไม่ส่งรายการบัญชี ยอดเงิน หรือข้อความเสียง. เพิ่ม popup หลังบันทึก 5 ครั้ง/7 วัน ไม่เกิน 30 วันและไม่ขัดจังหวะการบันทึก
## ขอบเขต
ออนไลน์คือ browser ID ที่ส่งสัญญาณใน 2 นาทีล่าสุด ไม่ใช่จำนวนบุคคลจริง; ผู้ใช้ในระบบเป็นช่วงเก็บประมาณ 90 วัน ไม่ใช่ยอดตลอดอายุเว็บ. ความคิดเห็นสมัครใจ ไม่ใส่ข้อมูลส่วนตัว. ไม่เก็บ IP ในตารางแอป แต่ผู้ให้บริการเครือข่ายอาจประมวลผล IP/log. ไม่มี secret หรือข้อมูลจริงใน GitHub. ยังไม่มีอีเมลแจ้งเตือน
## สถานะ
JavaScript syntax ผ่าน; runtime ทดสอบ HTTP ไม่สำเร็จเพราะเครื่องมือไม่มี Request/URL. ยังไม่ได้ทดสอบ D1 จริง, abuse/rate limit, mobile end-to-end หรือ deploy. HOLD จนตรวจครบ
