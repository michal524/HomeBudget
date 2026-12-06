# HomeBudget

**[Otwórz HomeBudget w przeglądarce](https://michal524.github.io/HomeBudget/)**

Wersja na GitHub Pages umożliwia dodawanie przychodów i wydatków, filtrowanie transakcji i sprawdzanie miesięcznego salda. Przy pierwszym otwarciu budżet jest pusty. Transakcje trafiają do tabeli SQLite. Silnik sql.js wykonuje zapytania w przeglądarce, a IndexedDB przechowuje plik bazy na urządzeniu. Przy pierwszym otwarciu nowej wersji aplikacja importuje wcześniejsze wpisy z localStorage. Aby wrócić do nich później, otwórz ten sam link na tym samym urządzeniu i w tym samym profilu. Wyczyszczenie danych witryny usuwa zapisany budżet.

## Wersja demonstracyjna z MySQL w Codespaces


1. Zaloguj się do GitHuba i [otwórz HomeBudget w Codespaces](https://codespaces.new/michal524/HomeBudget). Wybierz gałąź `main` i kliknij **Create codespace**.
2. Poczekaj na zakończenie konfiguracji. Środowisko uruchamia MySQL i aplikację, zakłada tabele i wprowadza dane przykładowe.
3. W zakładce **Ports** przy porcie **3000 – HomeBudget** kliknij ikonę **Open in Browser**. Powinno pojawić się pięć transakcji z saldem 4 203,60 zł.

Każda osoba uruchamia własną kopię demonstracyjną. Po pokazie wybierz **Stop codespace**. Wznowienie tego samego środowiska zachowuje dane, a usunięcie środowiska usuwa jego bazę. Uruchomienie wymaga dostępu do repozytorium i dostępnego limitu GitHub Codespaces.

## Uruchomienie lokalne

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

## Kolejne zadania zespołu

- Dodać rejestrację, logowanie i uprawnienia administratora.
- Podłączyć formularze zarządzania transakcjami i kategoriami.
- Dodać miesięczne limity i powiadomienia o ich przekroczeniu.
- Przygotować wykresy oraz zestawienia miesięczne i roczne.

Dane wyświetlane w tej wersji są fikcyjne. Kwoty w API są zapisane w groszach.
