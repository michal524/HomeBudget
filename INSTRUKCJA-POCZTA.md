# Poczta systemowa — Budżet Twojej Organizacji

## Konfiguracja na Windows

1. Utwórz osobne konto Gmail przeznaczone tylko dla aplikacji. Nie używaj prywatnej skrzynki ani danych rzeczywistych osób podczas prezentacji.
2. Zaloguj się do tego konta, przejdź na https://myaccount.google.com/security i włącz weryfikację dwuetapową.
3. Na https://myaccount.google.com/apppasswords utwórz hasło aplikacji o nazwie „Budżet Twojej Organizacji”. Google może nie udostępniać tej funkcji dla niektórych kont; nie wyłączaj zabezpieczeń, jeśli jej nie ma. Pomoc: https://support.google.com/accounts/answer/185833?hl=pl.
4. Zaktualizuj aplikację. W katalogu `%LOCALAPPDATA%\HomeBudget` (Win+R) uruchom Zatrzymaj.bat i zamknij wszystkie pozostałe skrypty BAT.
5. Otwórz PowerShell i wpisz:
```powershell
$root = Join-Path $env:LOCALAPPDATA 'HomeBudget'
notepad (Join-Path $root 'Poczta.json')
```
   Potwierdź utworzenie pliku. Zapisz go jako Poczta.json, nie Poczta.json.txt, z zawartością:
```json
{
  "user": "TWOJE_KONTO_SYSTEMOWE@gmail.com",
  "appPassword": "HASLO_APLIKACJI_GOOGLE"
}
```
   Zastąp oba przykłady własnymi wartościami. Wpisz wyłącznie wygenerowane 16-znakowe hasło aplikacji (spacje są usuwane automatycznie), nie główne hasło Gmaila. Nie wklejaj tych wartości w rozmowę, GitHub, dokumentację, prezentację ani zrzuty ekranu. Plik jest lokalnym sekretem w postaci jawnej, w katalogu użytkownika Windows; ogranicz dostęp do konta, nie synchronizuj pliku i nie udostępniaj kopii. Hasło aplikacji można unieważnić w Google.
6. Uruchom Uruchom.bat. Serwer zarządzanej instalacji odczytuje Poczta.json bezpośrednio ze stabilnego katalogu instalacji, niezależnie od wersji kontrolera i od zmiennej HOMEBUDGET_MAIL_CONFIG. Nie trzeba ponownie konfigurować poczty po aktualizacji. W server.log pojawia się informacja o odczytaniu konfiguracji (bez sekretów); nie jest to potwierdzenie wysyłki. Po zmianie Poczta.json nadal należy zatrzymać i uruchomić serwer. W trybie developerskim można ustawić zmienną HOMEBUDGET_MAIL_CONFIG na ścieżkę prywatnego pliku.
7. Zaloguj się i przejdź do **Mój profil → Poczta i dodatkowa weryfikacja**. Wybierz „Zweryfikuj adres e-mail”, wpisz swój adres odbiorczy (inny niż systemowy) i bieżące hasło do aplikacji. Wpisz kod z wiadomości. Status „Skonfigurowana” oznacza poprawny format konfiguracji, nie potwierdzenie połączenia. Dopiero odebrana wiadomość potwierdza rzeczywistą wysyłkę.
8. Opcjonalnie włącz dodatkową weryfikację kodem. Potwierdź kod z poczty, a następnie **zapisz wszystkie osiem kodów awaryjnych poza aplikacją**. Każdy jest jednorazowy; nie da się ich później odczytać.

Transport: wyłącznie smtp.gmail.com:465, TLS z weryfikacją certyfikatu, bez opcji wyłączania TLS. Wysyłka zależy od dostępu do internetu, ustawień i limitów Google. Przy błędzie sprawdź konfigurację, folder spam i czy hasło aplikacji nie zostało unieważnione. Nie włączaj kodów logowania bez sprawdzenia odbioru.

## Test demonstracyjny

Użyj fikcyjnego konta w aplikacji i kontrolowanej przez siebie skrzynki. Zweryfikuj adres, włącz kod, zapisz kody awaryjne, wyloguj się i zaloguj ponownie z kodem. Następnie przetestuj „Nie pamiętam hasła”: podaj login i zweryfikowany adres, odbierz kod resetowania i ustaw hasło. Po resecie weryfikacja logowania pozostaje włączona. Kod resetowania działa 15 minut, kod e-mail 5 minut, maksymalnie pięć prób; ponowienie wysyłki po minucie. Nie prezentuj kodów ani sekretów na ekranie wykładowcy.

## Brak internetu i odzyskiwanie

- Konta bez włączonej dodatkowej weryfikacji logują się normalnie bez internetu.
- Przy włączonej ochronie: podaj hasło, wybierz „Użyj kodu awaryjnego”, wpisz jeden niewykorzystany kod. Nie ma automatycznego pomijania weryfikacji. Jeśli nie uda się wysłać wiadomości, ekran proponuje kod awaryjny.
- Administrator może wysłać kod e-mailem na zweryfikowany adres z panelu kont lub nadal wystawić awaryjny kod resetowania hasła; nie wyłącza to kodów logowania.
- W przypadku utraty poczty i wszystkich kodów wyłącznie właściciel lokalnej instalacji z dostępem do plików Windows może wykonać procedurę poniżej. Operacja jest audytowana, poprzedzona kopią bazy, usuwa powiązanie adresu bezpieczeństwa i kody konkretnego konta oraz kończy jego sesje. Nie zmienia uprawnień, budżetów ani pozostałych kont. Nie odblokowuje kont zablokowanych administracyjnie.

Zamknij inne skrypty, następnie w PowerShell:
```powershell
$root = Join-Path $env:LOCALAPPDATA 'HomeBudget'
& node (Join-Path $root 'local\manager.mjs') recover-mail
```
Podaj właściwy login, potwierdź słowem ODZYSKAJ. Skrypt zatrzyma serwer i wykona kopię bazy przed zmianą. Zapisz jednorazowy kod wyświetlony w konsoli, uruchom Uruchom.bat i użyj „Nie pamiętam hasła”, jeśli potrzebujesz ustawić nowe hasło. Potem ponownie zweryfikuj adres i włącz ochronę. Nigdy nie udostępniaj kodu w rozmowie.

## Ograniczenia

Wersja GitHub Pages nie wysyła maili: nie ma serwera SMTP ani sekretów. E-mail jest dodatkową weryfikacją, nie silnym MFA zgodnym z NIST; docelowo stosuj TOTP lub klucze bezpieczeństwa. Dostęp do lokalnego systemu plików oznacza kontrolę nad bazą; chronienie konta Windows i kopii zapasowych jest niezbędne. Kopie baz mogą przywracać stare ustawienia bezpieczeństwa i kody awaryjne, więc po przywróceniu kopii sprawdź konta i ponownie wygeneruj zestaw kodów. Przywracanie starszej wersji aplikacji nie zachowuje później włączonej ochrony. Nie używaj tej demonstracyjnej instalacji jako systemu produkcyjnego bez audytu i silniejszego uwierzytelniania.
