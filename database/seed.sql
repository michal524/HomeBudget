INSERT INTO users (email, role) VALUES ('demo@homebudget.invalid', 'demo');
SET @demo = LAST_INSERT_ID();

INSERT INTO categories (user_id, name, kind) VALUES
  (@demo, 'Żywność', 'expense'), (@demo, 'Transport', 'expense'),
  (@demo, 'Mieszkanie', 'expense'), (@demo, 'Zlecenia', 'income'), (@demo, 'Praca', 'income');

INSERT INTO transactions (user_id, category_id, kind, amount_cents, booked_on, description)
SELECT @demo, c.id, c.kind, d.cents, d.booked_on, d.title
FROM (
  SELECT 'Żywność' AS category, 18640 AS cents, '2026-12-05' AS booked_on, 'Zakupy spożywcze' AS title
  UNION ALL SELECT 'Transport', 11000, '2026-12-04', 'Bilet miesięczny'
  UNION ALL SELECT 'Mieszkanie', 175000, '2026-12-03', 'Czynsz'
  UNION ALL SELECT 'Zlecenia', 85000, '2026-12-02', 'Projekt graficzny'
  UNION ALL SELECT 'Praca', 540000, '2026-12-01', 'Wynagrodzenie'
) d JOIN categories c ON c.user_id = @demo AND c.name = d.category;

INSERT INTO budget_limits (user_id, category_id, month_start, amount_cents)
SELECT @demo, id, '2026-12-01', 60000 FROM categories WHERE user_id = @demo AND name = 'Żywność';
