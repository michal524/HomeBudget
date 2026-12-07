# Budżet wydziałów

**[Otwórz demo pracownika i skarbnika](https://michal524.github.io/HomeBudget/)**

## Instalacja lokalna Windows
[Pobierz ZIP z gałęzi main](https://github.com/michal524/HomeBudget/archive/refs/heads/main.zip) i zapoznaj się z [instrukcją instalacji](INSTRUKCJA-WINDOWS.md). Wymagane Node.js 24 LTS oraz Git. Pliki BAT instalują, uruchamiają, aktualizują i zatrzymują lokalny serwer, tworzą i przywracają kopie oraz umożliwiają powrót do poprzedniego wydania. Dane instytucji są w %LOCALAPPDATA%/HomeBudget/Dane/budget.sqlite, oddzielone od kodu. Serwer lokalny nie wymaga MySQL i nie jest dostępny z innych komputerów. Demo GitHub Pages jest niezależne.

## Zaproszenie i rejestracja na GitHub Pages

Po pierwszym otwarciu aplikacja automatycznie pobiera początkową bazę SQLite z dwoma wydziałami, budżetami i przykładowymi profilami. Kolejne uruchomienia otwierają własną kopię w przeglądarce.

1. Zaloguj się jako **admin@demo** z hasłem **BudzetDemo1**. Pozostałe konta pokazowe to **pracownik@demo** oraz **skarbnik@demo** z tym samym hasłem. Formularz udostępnia te dane pod pozycją **Dane do testowania**.
2. Wybierz wydział, kliknij **Utwórz zaproszenie** i **Otwórz zaproszenie**.
3. Wpisz testowy login i hasło. Po kliknięciu **Utwórz konto** możesz od razu zgłosić wydatek we wskazanym wydziale.
4. Użyj **Wyloguj**, aby sprawdzić ponowne logowanie. Zaproszenie działa jeden raz, w tym samym profilu przeglądarki.

W sekcji **Wydziały** administrator może utworzyć wydział z budżetem w złotych lub zmienić jego budżet. Nowy wydział od razu pojawia się przy edycji kont i tworzeniu zaproszeń. Budżet można obniżyć do wysokości już zatwierdzonych wydatków.

W edycji konta można wpisać imię, nazwisko, e-mail i funkcję służbową. Pola wyboru pozwalają osobno nadać podgląd budżetów wszystkich wydziałów oraz historii decyzji. Prawo podejmowania decyzji wynika z roli skarbnika.

Panel administratora pokazuje listę użytkowników tej instancji. Wyszukaj konto, wybierz **Edytuj**, ustaw wydział i rolę, a następnie kliknij **Zapisz zmiany**. Po ponownym zalogowaniu użytkownik trafi do odpowiedniego panelu. Dotychczasowe zgłoszenia zachowują wydział przypisany w chwili ich wysłania.

Przykład obejmuje jedną instytucję i dwa wydziały. W publicznym demo Anna z Wydziału Informatyki zgłasza zakup za 350 zł. Wyloguj się i zaloguj na konto skarbnika, aby zobaczyć kwotę pozostałą po decyzji, zatwierdzić zgłoszenie albo odrzucić je z uzasadnieniem. Po zatwierdzeniu wróć do widoku Anny. Przy początkowym budżecie 2 000 zł dostępne środki wynoszą 1 650 zł.

GitHub Pages zapisuje demo w SQLite na urządzeniu. Wcześniejsze zgłoszenia koła są widoczne w historii, a [budżet osobisty](https://michal524.github.io/HomeBudget/osobisty.html) nadal ma własną bazę.

## Konta instytucji na wspólnym serwerze

1. Uruchom aplikację poleceniami `npm ci` i `npm start` (Node.js 24+), albo [utwórz Codespace](https://codespaces.new/michal524/HomeBudget) i otwórz port 3000.
2. Zarejestruj konto przeznaczone dla administratora. W terminalu tej instancji wykonaj raz `node first-admin.js LOGIN`, wpisując własny sprawdzony login. Odśwież stronę. Polecenie działa tylko do utworzenia pierwszego administratora.
3. Po rejestracji pracownika i skarbnika administrator wybiera wydział i rolę na ich kontach. Użytkownik odświeża stronę po przypisaniu. Pracownik zgłasza wydatek we własnym wydziale. Skarbnik widzi oczekujące wydatki całej instytucji.
4. Pracownik widzi decyzję po odświeżeniu panelu. Odrzucenie wymaga uzasadnienia. Serwer sprawdza dostępne środki i przyjmuje tylko jedną decyzję dla danego zgłoszenia.

Dane serwerowe są w `.club-data/budget.sqlite`. Wszystkie osoby muszą korzystać z tej samej instancji. Test ról i rozliczenia wydatków: `node test-club.js`.

Po zalogowaniu skarbnik widzi budżet, zatwierdzone wydatki, kwotę oczekującą i dostępne środki każdego wydziału. W sekcji **Historia decyzji** może połączyć filtr wydziału ze statusem decyzji i sprawdzić uzasadnienie odrzucenia.

## Bezpieczeństwo kont
Administrator może blokować i odblokowywać inne konta. Blokada usuwa aktywne sesje; odblokowanie wymaga ponownego logowania. Nie można zablokować własnego konta administratora. Administrator może wygenerować jednorazowy kod odzyskiwania (15 minut), przekazać go zaufanym kanałem, a użytkownik wprowadza kod i nowe hasło przez „Nie pamiętam hasła”. Po zmianie hasła dotychczasowe sesje wygasają. W demo kod działa tylko w tej samej przeglądarce. Serwer ogranicza operacje logowania, rejestracji i resetu do 20 prób na IP w ciągu 15 minut (licznik w pamięci, przy proxy wymaga świadomej konfiguracji). Dziennik pokazuje ostatnie 200 operacji administratora bez haseł i kodów. Daty utworzenia starszych kont nie są rekonstruowane.

## Indywidualne uprawnienia
Administrator wybiera osobno zakres dodatkowego raportu budżetów i historii decyzji: brak, własny wydział lub wszystkie wydziały. Bez przypisanego wydziału zakres „własny” nie daje dostępu. Skarbnik zawsze ma oba raporty, lecz można odebrać mu prawo podejmowania decyzji (tryb tylko do odczytu). Pracownikowi można odebrać prawo zgłaszania wydatków, pozostawiając podgląd własnych zgłoszeń i podstawowego salda wydziału. Uprawnienia do operacji nigdy nie rozszerzają roli. Zmiany są sprawdzane przy każdym żądaniu serwera i zapisywane w dzienniku administracyjnym. Otwarty panel może wymagać odświeżenia. Istniejące konta zachowują poprzednie uprawnienia, a migracja tworzy dodatkową tabelę bez usuwania danych. Demo lokalne nie stanowi granicy bezpieczeństwa.

## Okresy budżetowe
Administrator otwiera kolejny okres miesięczny lub roczny. Okres początkowy zachowuje wszystkie istniejące wydatki i budżety bez przypisywania im nieznanych dat. Otwarcie nowego okresu jest możliwe tylko po rozpatrzeniu oczekujących zgłoszeń; zamyka poprzedni, zachowuje jego kwoty w archiwum i zaczyna nowe budżety od 0 zł. Administrator następnie ustala nowe kwoty dla wydziałów. Okresy są uruchamiane ręcznie (bez automatycznej zmiany według zegara), nie pokrywają się i nie można ponownie otworzyć zamkniętego okresu. Historia decyzji pozostaje dostępna z filtrem okresu. Archiwum jest ograniczone uprawnieniami i bieżącym przypisaniem do wydziału. Skarbnik nie może rozpatrzyć własnego wcześniejszego zgłoszenia; potrzebny jest inny skarbnik. Interfejs przesyła identyfikator bieżącego okresu przy zmianach budżetu i nowych zgłoszeniach, aby odrzucić nieaktualny formularz. Stare wywołania API bez identyfikatora nadal korzystają z aktualnego okresu.

## Kategorie i limity wydatków
Administrator może dodawać kategorie oraz ustawić lub usunąć limit dla pary wydział–kategoria w bieżącym okresie. Limit 0 zł blokuje zatwierdzanie wydatków danej kategorii, a brak limitu pozostawia wyłącznie kontrolę całkowitego budżetu. Limity są dodatkowymi sufitami, nie wydzielonymi pulami, więc ich suma nie musi odpowiadać budżetowi. Zatwierdzanie sprawdza jednocześnie oba ograniczenia; oczekujące zgłoszenia nie rezerwują środków. Można je odrzucać niezależnie od limitu. Nie można obniżyć limitu poniżej zatwierdzonych wydatków. Historyczne zgłoszenia zachowują kategorię „Bez kategorii”, a starsze klienty API bez pola categoryId korzystają z tej kategorii. Katalog jest wspólny dla okresów; limity nie są automatycznie kopiowane do kolejnego okresu. Raport kategorii obejmuje bieżące i archiwalne okresy zgodnie z uprawnieniami do budżetów oraz przypisaniem do wydziału. Zmiany kategorii i limitów trafiają do dziennika administracyjnego.

## Korekty finansowe
Skarbnik z prawem podejmowania decyzji może korygować kwotę zatwierdzonego wydatku innego pracownika w aktywnym okresie. Wymagane jest uzasadnienie, a kwota 0 zł oznacza całkowity zwrot. Pierwotna kwota, decyzja i kategoria nie są nadpisywane: każda korekta dodaje niezmienny wpis z kwotami przed i po, autorem, datą i numerem wersji. Zwiększenia sprawdzają budżet wydziału i limit kategorii; zmniejszenia zwalniają środki. Raporty, kolejne zatwierdzenia, limity i archiwizacja korzystają z efektywnej kwoty. Nie można korygować zamkniętego okresu ani własnego zgłoszenia. API wymaga bieżącej wersji i okresu, co zapobiega nadpisaniu równoległej korekty. Pracownik widzi własne korekty, czytelnik historii widzi również korekty zgodnie z jej zakresem, administrator widzi dziennik wszystkich korekt. Wersja lokalna nie jest zabezpieczeniem przed właścicielem przeglądarki. Korekty po zamknięciu okresu i księgowe dokumenty korygujące nie są jeszcze obsługiwane.

## Dokumenty i rozliczenia wydatków
Właściciel oczekującego zgłoszenia może dołączyć ofertę lub wycenę; po zatwierdzeniu może dołączyć fakturę, paragon, potwierdzenie płatności lub inny dokument zakupu/zwrotu. PDF, JPG i PNG (do 3 MiB, 6 plików na zgłoszenie, 64 MiB łącznie na bazę); pliki są przechowywane w bazie, nie w publicznym katalogu. API sprawdza typ i sygnaturę, nie wykonuje skanowania antywirusowego. Pobieranie i metadane tylko dla właściciela oraz skarbnika (oczekujące zgłoszenia wymagają prawa decyzji); dostęp do raportów i rola administratora same nie przyznają dostępu do plików. Pliki nie są renderowane w aplikacji. W publicznym demo stosuj wyłącznie fikcyjne dane, ponieważ pliki pozostają w lokalnej przeglądarce bez rzeczywistej izolacji kont. Przed produkcją konieczne są bezpieczne przechowywanie, kopie zapasowe, skanowanie i polityka retencji. Nie ma jeszcze usuwania plików ani zwiększania limitu miejsca z UI.

Skarbnik z prawem decyzji może rozliczyć cudzy zatwierdzony wydatek po sprawdzeniu co najmniej jednego dokumentu zakupu/zwrotu oraz podaniu faktycznej kwoty równej bieżącej kwocie po korektach. Rozliczenie nie zmienia salda; rozbieżność wymaga wcześniejszej korekty. Każda weryfikacja pozostaje w historii, a kolejna korekta kwoty lub dodanie dowodu zakupu powoduje powrót do weryfikacji. Dokumenty i rozliczenia są możliwe także po zamknięciu okresu (bez możliwości zmiany jego kwot). Zamknięcie okresu nie wymaga rozliczenia wszystkich wydatków. Nie jest to system księgowy ani automatyczna kontrola autentyczności faktur.

## Kierownik wydziału i dashboard finansowy
Administrator może przypisać rolę kierownika do jednego wydziału. Kierownik widzi raporty, archiwum, kategorie oraz dashboard przypisanego wydziału; nie może zgłaszać, zatwierdzać, korygować ani rozliczać wydatków, zarządzać budżetem lub pobierać dokumentów. Ustawienia dodatkowych uprawnień nie rozszerzają tego zakresu. Administrator i skarbnik widzą dashboard całej instytucji. Dashboard pozwala wybierać okres, a administrator i skarbnik także wydział. Rozdziela zatwierdzone wydatki na rozliczone i nierozliczone, pokazuje dostępne środki, oczekujące zgłoszenia, brak dokumentów i oczekiwanie na weryfikację. Rozliczenie nie oznacza księgowania płatności. Nowe wydziały: Architektury, Inżynierii Środowiska, Budownictwa, Elektrotechniki i Mechaniczny. Migracja jednorazowa nie zmienia istniejących budżetów, nowe jednostki otrzymują 0 zł; zachowuje identyfikatory kont i sprawdza klucze obce przy rozszerzaniu schematu ról. Administrator musi przydzielić budżety i role.

## Bezpośrednie tworzenie kont
Administrator może dodać konto bez zaproszenia z wybraną rolą, wydziałem, danymi pracownika i hasłem tymczasowym (minimum 12 znaków, opcjonalny generator losowy). Pracownik i kierownik wymagają przypisania wydziału. Hasło jest haszowane, nie jest ujawniane w odpowiedzi API ani dzienniku. Pierwsze logowanie zwraca jedynie stan wymuszonej zmiany hasła: wszystkie operacje finansowe, administracyjne i pobieranie plików są zablokowane aż do ustawienia innego hasła. Zmiana wymaga dotychczasowego hasła, unieważnia wszystkie sesje i kody resetowania i wymaga ponownego logowania. Odzyskanie dostępu kodem resetowania nie usuwa obowiązku pierwszej zmiany. Dotychczasowe konta i zaproszenia pozostają bez zmian. Demo pozostaje lokalne; używaj tylko fikcyjnych danych i osobnych haseł testowych.

## Interfejs HomeBudget
Panel ma nawigację zależną od roli: skróty prowadzą do dostępnych sekcji na tej samej stronie. Na mniejszych ekranach menu przewija się poziomo, a szerokie tabele mają własne przewijanie. Karty budżetu, statusy zgłoszeń i rozliczeń oraz paski wykorzystania środków mają spójne oznaczenia kolorystyczne i tekstowe. Zmiany dotyczą prezentacji; nie zmieniają uprawnień, schematu danych ani zasad rozliczeń.

## API dla panelu skarbnika

Zalogowany skarbnik pobiera kolejkę z pola `queue` odpowiedzi `GET /api/club`. Każdy wpis zawiera identyfikator, pracownika, wydział, cel, kwotę i dostępny budżet w groszach. Decyzję wysyła do `POST /api/club/requests/:id/decision` jako JSON z polem `status` równym `approved` lub `rejected`. Dla odrzucenia wymagane jest też pole `reason`.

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

## Strona główna organizacji
HomeBudget używa neutralnego słownictwa organizacji i działów; istniejące identyfikatory i nazwy w bazie pozostają bez zmian, a prefiks Wydział jest prezentowany jako Dział. Kalendarz, zegar urządzenia i imieniny działają bez połączenia z internetem. Dane imienin: filiptammergard/namedays, licencja MIT w ui/NAMEDAYS-LICENSE.txt. Dziennik prezentuje znane pola operacji po polsku, z wyszukiwaniem i filtrem; surowy JSON pozostaje w bazie i nie jest wyświetlany. Kalendarz służy do przeglądania dat i imienin, nie zapisuje wydarzeń.

## Budżet Twojej Organizacji
Widoczna nazwa aplikacji to Budżet Twojej Organizacji. Nazwa repozytorium i katalogu instalacji HomeBudget pozostają bez zmian, aby zachować mechanizm aktualizacji i dane. Menu przełącza osobne widoki, dostępne według roli; pulpit pokazuje kalendarz, skróty i podsumowanie finansowe. Formularze, dziennik, decyzje i raporty znajdują się na oddzielnych ekranach.

## Kalendarz, powiadomienia i profil
Wydarzenia: prywatne (tylko właściciel), działowe (administrator i kierownik własnego działu tworzą/edytują, przypisani użytkownicy widzą), ogólne (administrator tworzy/edytuje, wszyscy widzą). Można zapisać datę, opcjonalną godzinę, rodzaj i opis, edytować i usuwać z kontrolą wersji. Maksymalnie 500 wydarzeń na twórcę. Przypomnienia obejmują dzisiejszy dzień i 7 kolejnych dni w strefie Europe/Warsaw. Powiadomienia to bieżące, uprawnieniowo ograniczone informacje z danych (decyzje, korekty, dokumenty, progi 80/90/100% budżetu i terminy); odczyt zapisuje się osobno dla użytkownika. Nie jest to niezmienny dziennik powiadomień ani wysyłka e-mail/push; odświeżają się po zalogowaniu, operacji lub przyciskiem Odśwież. Profil umożliwia edycję własnego imienia, nazwiska, e-maila i telefonu oraz zmianę hasła z unieważnieniem sesji. Rola, stanowisko, przypisanie i uprawnienia pozostają administracyjne. Inicjały zamiast zdjęcia. Nowe tabele są migracją addytywną, nie nadpisują dotychczasowych danych. Demo nadal lokalne.

## Analizy finansowe i eksport
Nowy widok Analizy finansowe wykorzystuje wyłącznie agregaty w dotychczasowym zakresie budżetów: administrator/skarbnik cała organizacja, kierownik własny dział, pracownik własny dział oraz dodatkowy przyznany zakres budżetów. Bez dodatkowych szczegółów cudzych zgłoszeń, osób lub dokumentów. Kwoty zatwierdzone uwzględniają korekty; oczekujące nie rezerwują środków. Porównania okresów i lat obejmują istniejące, niepokrywające się okresy; okres początkowy bez dat nie wchodzi do porównań rocznych. Miesięczne zestawienie według daty decyzji UTC, korekty przypisane do pierwotnej decyzji. Prognoza tylko aktywnego datowanego okresu, po minimum 7 dniach (lub jednej czwartej krótkiego okresu) i dodatnich wydatkach; ekstrapolacja średniego tempa oraz +/-20% tempa pozostałych dni, nie plan płatności. Excel to rzeczywisty XLSX z siedmioma arkuszami, liczbowymi kwotami, formatami, filtrem i zamrożonym nagłówkiem. PDF A4 poziomo zawiera tabele, wykresy, zakres, datę i numerację stron; strony renderowane jako obrazy dla polskich znaków (tekst nie jest wyszukiwalny). Oba pliki generowane lokalnie bez zewnętrznej usługi i nowych zależności, zgodnie z filtrem działu, okresu oraz roku. Raporty to migawki, nie zmieniają bazy. Nie obejmują wydatków osobistych ani potwierdzenia płatności.

## Faktury, płatności i kontrahenci
Kontrahenci: administrator oraz skarbnik z uprawnieniem decyzji mogą dodawać, edytować i dezaktywować. Opcjonalny polski NIP (kontrola sumy kontrolnej, nie weryfikacja rejestru urzędowego), adres i kontakt. Faktury w PLN są tworzone przez uprawnionego skarbnika dla zatwierdzonych cudzych wydatków (również archiwalnych); łączna kwota aktywnych faktur nie może przekraczać aktualnej zatwierdzonej kwoty. Unikalny aktywny numer w obrębie kontrahenta. Można wskazać istniejący załącznik faktury tego wydatku. Dane faktury są migawką, nie podlegają nadpisaniu; fakturę bez płatności netto można anulować z uzasadnieniem i zarejestrować ponownie. Płatności częściowe i pełne zapisuje skarbnik; odwrócenie błędnego zapisu to niezmienny ujemny wpis, nie zwrot środków. Żadne przelewy nie są wykonywane. Własne wydatki nie mogą być rozliczane przez samego skarbnika. Administrator i skarbnik widzą pełny rejestr; kierownik tylko dział, pracownik własne faktury, bez kontaktów kontrahentów i historii płatności. Dostęp do plików pozostaje zgodny z regułami dokumentów. Terminy niezapłaconych faktur są automatycznymi, tylko do odczytu wpisami kalendarza; przypomnienia 7 dni przed terminem i po terminie, uwzględniają kwotę pozostałą. Analizy i eksport obejmują sumy faktur, płatności netto, należności i zaległości dla wybranego okresu/działu, nie doliczają ich do zatwierdzonych wydatków. Nie jest to system księgowy, KSeF, weryfikacja faktur ani integracja bankowa. Nowe tabele są migracją addytywną w obu trybach.

### Odporność aktualizatora na awarie
Oddzielna blokada SQLite BEGIN IMMEDIATE zastępuje katalog blokady. System zwalnia ją po zamknięciu procesu; nie usuwamy pliku blokady. Nieznana stara blokada nadal wymaga ręcznego potwierdzenia po restarcie. Naprawiono również wyścig przy odczycie usuwanego znacznika serwera. Już zainstalowana starsza wersja kontrolera wymaga jednorazowego odświeżenia po aktualizacji aplikacji — instrukcja w INSTRUKCJA-WINDOWS.md. Kolejne udane aktualizacje odświeżają kontroler automatycznie. Niedokończone migracje nadal chroni pending.json i kopie zapasowe.

## Indywidualny wygląd aplikacji
W Mój profil → Ustawienia wyglądu użytkownik wybiera jasny, ciemny lub systemowy motyw oraz zielony, niebieski, fioletowy, bordowy, bursztynowy lub grafitowy akcent. Dwa kompaktowe pola wyboru zapisują zmianę od razu; powrót do domyślnego jasnego zielonego. Preferencje zapisują się w addytywnej tabeli member_appearance dla zalogowanego konta, zarówno w SQLite serwera, jak i SQL.js demo; nie wpływają na role, dane finansowe ani inne konta. Motyw systemowy reaguje na zmianę prefers-color-scheme bez odświeżania. Ekrany bez zalogowanego konta używają ostatniego motywu urządzenia (lokalnie zapisana wyłącznie nazwa motywu, bez danych konta), domyślnie jasnego. Ciemny motyw ma neutralne grafitowe tła na całej stronie; kolor akcentu nie zastępuje tła dużych paneli. Wszystkie widoki organizacji używają wspólnych tokenów, kolory statusów finansowych pozostają semantyczne. Raporty do druku i wcześniejszy niezależny moduł budżetu osobistego nie są zmieniane. Nie ma ustawień konkretnej instytucji ani zmiany nazwy aplikacji.

## Dostępność cyfrowa (kierunek WCAG 2.2 AA)
Panel dostępności w nagłówku i nawigacji każdej roli: indywidualne skalowanie tekstu 100/125/150/200%, wysoki kontrast (jasny i ciemny), mocniejszy fokus oraz ograniczenie animacji. Addytywna tabela member_accessibility, tylko własne konto, bez modyfikacji danych finansowych. Odnośnik pomijający menu, fokus na nagłówku przy zmianie widoku, obsługa dat strzałkami, tekstowe wartości wykresów, podpisy tabel, widoczne komunikaty i istniejące regiony status/alert. Wspieramy systemowe prefers-reduced-motion i forced-colors. Nie stosujemy nakładek automatycznie deklarujących zgodność ani dźwiękowych komunikatów wymaganych do obsługi. Celem jest WCAG 2.2 AA (https://www.w3.org/TR/WCAG22/), w szczególności 1.3.1, 1.4.1, 1.4.3, 1.4.4, 1.4.10, 1.4.11, 2.1.1, 2.4.1, 2.4.3, 2.4.7, 2.4.11, 4.1.2, 4.1.3. Testy automatyczne są częściowe; ręczny audyt wszystkich ścieżek z NVDA/Narrator, kontrastu, powiększenia i reflow oraz dokumentów eksportowanych jest nadal potrzebny. PDF pozostaje rastrowy i nie jest dostępny dla czytników ekranu; dostępne są dane HTML i XLSX, bez deklaracji pełnej zgodności eksportu. Ekrany niezalogowane zachowują domyślne preferencje dostępności, niezależne od ostatniego konta.

## Poczta Gmail i bezpieczeństwo kont
Lokalna instalacja obsługuje Gmail SMTP TLS 465, bez przekazywania hasła aplikacji do przeglądarki. Konfiguracja i instrukcja: [INSTRUKCJA-POCZTA.md](INSTRUKCJA-POCZTA.md). Osobny zweryfikowany adres bezpieczeństwa, opcjonalne 8-cyfrowe kody e-mail (5 min, 5 prób), 8 jednorazowych kodów awaryjnych (128-bitowe), reset hasła przez e-mail (15 min). Kody i tokeny w bazie przechowywane jako skróty, krótkie kody zabezpieczone HMAC z kluczem procesu. Brak sesji przed ukończeniem weryfikacji. Reset hasła nie wyłącza dodatkowej weryfikacji. Awaryjne odzyskanie wyłącznie przez fizycznego właściciela instalacji po kopii bazy. Kontakt w profilu nie jest adresem do odzyskiwania. Poczta opcjonalna; wcześniejsze konta nadal działają bez zmian. GitHub Pages nie wysyła wiadomości. Kody e-mail są dodatkową weryfikacją, nie spełniają wymagań NIST dla silnego MFA. Brak integracji finansowych powiadomień e-mail w tym etapie.

## Indywidualny dostęp do modułów
Administrator ma stały pełny dostęp, także do zarządzania użytkownikami. Dla każdej pozostałej roli administrator w edycji konta zapisuje osobną listę modułów (14 pozycji). Przydzielenie modułu nie zwiększa zakresu danych ani uprawnień wynikających z roli i działu. Nowe konta, również tworzone przez administratora lub zaproszenie demo, zaczynają bez modułów; strona główna (zegar, imieniny), profil, bezpieczeństwo i dostępność pozostają dostępne. Pierwsza migracja zachowuje dotychczasowe możliwości kont przez przyznanie istniejącego katalogu, lecz nowe moduły w przyszłości nie będą domyślnie przyznane. Powiadomienia administratora o kontach oczekujących na przydział; zapis listy (również pustej) oznacza rozpatrzenie. Rewizja zapobiega nadpisaniu równoległej edycji, dziennik zapisuje nadane i odebrane moduły. Serwer sprawdza każdą operację i filtruje snapshot, pliki, powiadomienia, zdarzenia oraz dane faktur w analizach. Zgłoszenia własnych wydatków zawierają podstawowe saldo działu; faktury dostępne do rejestracji zawierają wymagany wybór aktywnego kontrahenta (id/nazwa) nawet bez dostępu do pełnej bazy kontrahentów; korekty wymagają także historii decyzji. Raporty mogą zawierać agregaty finansowe i historyczne właściwe dla ich zakresu. Odebranie dostępu obowiązuje przy następnym żądaniu serwera; otwarty ekran i wcześniej pobrane pliki nie są zdalnie usuwane, wymagane odświeżenie. Demo w przeglądarce stosuje te same reguły, lecz właściciel przeglądarki kontroluje jej bazę.
