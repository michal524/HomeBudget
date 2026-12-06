CREATE TABLE IF NOT EXISTS users (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(254) NOT NULL UNIQUE,
  role ENUM('demo', 'user', 'admin') NOT NULL,
  password_hash VARCHAR(255),
  CHECK (role = 'demo' OR password_hash IS NOT NULL)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS categories (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  name VARCHAR(100) NOT NULL,
  kind ENUM('income', 'expense') NOT NULL,
  UNIQUE (user_id, kind, name),
  UNIQUE (user_id, id, kind),
  FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS transactions (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  category_id INT UNSIGNED NOT NULL,
  kind ENUM('income', 'expense') NOT NULL,
  amount_cents INT UNSIGNED NOT NULL CHECK (amount_cents > 0),
  booked_on DATE NOT NULL,
  description VARCHAR(255),
  INDEX (user_id, booked_on),
  FOREIGN KEY (user_id, category_id, kind) REFERENCES categories(user_id, id, kind)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS budget_limits (
  user_id INT UNSIGNED NOT NULL,
  category_id INT UNSIGNED NOT NULL,
  kind ENUM('income', 'expense') NOT NULL DEFAULT 'expense' CHECK (kind = 'expense'),
  month_start DATE NOT NULL CHECK (DAY(month_start) = 1),
  amount_cents INT UNSIGNED NOT NULL CHECK (amount_cents > 0),
  PRIMARY KEY (user_id, category_id, month_start),
  FOREIGN KEY (user_id, category_id, kind) REFERENCES categories(user_id, id, kind)
) ENGINE=InnoDB;
