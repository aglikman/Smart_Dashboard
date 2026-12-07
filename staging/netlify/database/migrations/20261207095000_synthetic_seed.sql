INSERT INTO workshops(name,branch,starts_at,capacity) VALUES
 ('בדיקה — גוזלים','יהוד','2026-12-20T10:00',10),
 ('בדיקה — מתגלגלים','הרצליה','2026-12-21T11:30',8),
 ('בדיקה — זוחלים','צפון תל אביב','2026-12-22T09:00',10);
INSERT INTO enrollments(workshop_id,parent,child,phone,price_cents) VALUES
 (1,'הורה בדיקה 001','ילד בדיקה 001','',109000),
 (1,'הורה בדיקה 002','ילד בדיקה 002','',98000),
 (2,'הורה בדיקה 003','ילד בדיקה 003','',109000);
INSERT INTO payments(enrollment_id,amount_cents,method,reference) VALUES
 (1,60000,'buyme','TEST-VOUCHER-001'),(1,49000,'card','TEST-CARD-001'),(2,22000,'cash','TEST-CASH-002');
INSERT INTO tasks(title,owner,due) VALUES
 ('בדיקה — מעקב יתרה של הורה 002','צוות בדיקות','2026-12-18'),
 ('בדיקה — תיאום סדנת המשך','צוות בדיקות','2026-12-19');
UPDATE backup_state SET revision=1 WHERE id=1;
