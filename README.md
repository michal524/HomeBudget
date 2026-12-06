# Budżet koła naukowego

**[Otwórz budżet organizacji](https://michal524.github.io/HomeBudget/)**

Członek koła wybiera wydarzenie, podaje cel i kwotę zakupu, a następnie wysyła zgłoszenie. Panel pokazuje budżet wydarzenia, wydatki zatwierdzone, dostępną kwotę i sumę oczekujących zgłoszeń. Zgłoszenie na 150 zł przy budżecie 1 000 zł pozostawia dostępne 1 000 zł do chwili zatwierdzenia.

## Pokaz w przeglądarce

GitHub Pages uruchamia lokalne demo członka koła z dwoma przykładowymi wydarzeniami. Baza SQLite jest zapisywana w tym profilu przeglądarki. [Poprzedni budżet osobisty](https://michal524.github.io/HomeBudget/osobisty.html) korzysta z osobnego pliku i zachowuje dotychczasowe transakcje.

## Wspólny budżet i konta

Uruchom aplikację poleceniami `npm ci` i `npm start` (Node.js 24+), albo [utwórz Codespace](https://codespaces.new/michal524/HomeBudget) i otwórz port 3000. Wybierz **Załóż konto**, aby utworzyć konto członka. Użytkownicy tej samej instancji widzą wspólne sumy dla wydarzeń oraz listę własnych zgłoszeń. Dane organizacji zapisują się w pliku `.club-data/budget.sqlite` na serwerze. Każdy nowy Codespace to osobna instancja.

Panel decyzji skarbnika oraz zarządzanie kontami przez administratora są planowanymi kolejnymi etapami. Test kont i dostępu uruchamia polecenie `node test-club.js`.

## Archiwalna wersja osobista z MySQL

Projekt działa z Node.js 24 lub nowszym i MySQL 8.4. Na już skonfigurowanym komputerze uruchom MySQL, wykonaj `npm ci` po pobraniu nowych zależności, a następnie `npm start`. Otwórz http://127.0.0.1:3000. Polecenia npm wykonuj w folderze projektu.

### Pierwsza konfiguracja na innym komputerze

1. Utwórz bazę i lokalnego użytkownika w MySQL jako administrator. Wstaw własne losowe hasło w miejsce tekstu przykładowego.

   ```sql
   CREATE DATABASE homebudget CHARACTER SET utf8mb4;
   CREATE USER 'homebudget'@'localhost' IDENTIFIED BY 'TUTAJ_WLASNE_HASLO';
   GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, REFERENCES ON homebudget.* TO 'homebudget'@'localhost';
   ```

2. Skopiuj `.env.example` do `.env`. Wpisz port serwera, hasło konta bazy oraz ścieżkę do klucza publicznego tego serwera (plik `public_key.pem` w katalogu danych MySQL) w polu `DB_PUBLIC_KEY_FILE`.
3. Wykonaj `npm ci`, a potem `npm run db:init`. Polecenie tworzy tabele użytkowników, kategorii, transakcji i limitów. Przy pierwszym uruchomieniu dodaje konto demonstracyjne z pięcioma transakcjami i limitem 600 zł na żywność w grudniu 2026. Można je uruchomić ponownie.
4. Uruchom `npm start`. Pod adresem `/api/demo` serwer udostępnia transakcje konta demonstracyjnego z grudnia 2026.

### Wznowienie przenośnej instancji na Windows

Na komputerze z instancją przygotowaną dla HomeBudget baza korzysta z portu 33316. Po restarcie Windows uruchom w PowerShell poniższe polecenie i pozostaw okno otwarte. W drugim terminalu uruchom `npm start` w folderze projektu zawierającym lokalny plik `.env`.

```powershell
& "$env:LOCALAPPDATA/HomeBudget/MySQL/mysql-8.4.13-winx64/bin/mysqld.exe" "--defaults-file=$env:LOCALAPPDATA/HomeBudget/MySQL/homebudget.ini" --console
```
