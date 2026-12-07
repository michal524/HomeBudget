# HomeBudget – instalacja na Windows (wersja uczelniana)
## Pierwsze uruchomienie
1. Zainstaluj Node.js 24 LTS (https://nodejs.org/) oraz Git for Windows (https://git-scm.com/download/win). Zamknij i otwórz ponownie terminal/Explorer po instalacji, jeżeli polecenia nie są rozpoznawane.
2. Pobierz ZIP aktualnej gałęzi main z https://github.com/michal524/HomeBudget/archive/refs/heads/main.zip, rozpakuj i uruchom **Instaluj.bat**. Internet jest wymagany do pobrania kodu i zależności. Instalacja nie wymaga uprawnień administratora Windows. Nie uruchamiaj pobranego kodu z nieznanego źródła.
3. Instalator klonuje main, instaluje zależności, uruchamia testy API i uruchamia serwer pod http://127.0.0.1:3000. Kopiuje pliki startowe do %LOCALAPPDATA%\HomeBudget. Jeżeli przeglądarka nie otworzy się automatycznie, wpisz ten adres ręcznie.
4. Wybierz „Załóż konto”, zarejestruj własny login i hasło. Uruchom **Pierwszy_admin.bat** z katalogu instalacji i wpisz ten login. Odśwież stronę. Nie ma wbudowanego hasła administratora. Następnie utwórz konta skarbnika, kierownika i pracownika w panelu administratora.
5. Przydziel fikcyjne budżety wydziałom na potrzeby prezentacji. Baza startowa zawiera dotychczasowe wydziały i kwoty przykładowe, nie prawdziwe dane uczelni.

## Codzienna obsługa
- Uruchom.bat – uruchamia serwer w tle i otwiera przeglądarkę. Przy pierwszym uruchomieniu skryptu danego dnia (UTC) tworzy kopię istniejącej bazy, jeżeli tego dnia nie utworzono jeszcze kopii.
- Zatrzymaj.bat – bezpiecznie zatrzymuje zarządzaną instancję.
- Aktualizuj.bat – pobiera najnowszy commit main z GitHuba, instaluje zależności i testuje API. Zatrzymuje serwer dopiero po przygotowaniu kodu, tworzy kopię bazy, uruchamia nową wersję i kontroluje integralność bazy. Jeżeli start/migracja nie powiedzie się, próbuje przywrócić poprzednią wersję oraz kopię bazy. Nie zastępuje testów funkcjonalnych po wdrożeniu.
- Kopia_zapasowa.bat – tworzy spójną kopię SQLite (również podczas pracy). Plik zawiera wszystkie konta, hashe haseł, dane finansowe i dokumenty. Chroń go jak oryginalną bazę.
- Przywroc_kopie.bat – wyświetla dostępne kopie, pozwala wskazać numer i po potwierdzeniu PRZYWROC przywraca wybraną bazę. Przed podmianą zapisuje obecną bazę. Jeżeli bieżący kod nie uruchomi się z kopią, próbuje odtworzyć bieżące dane. Kopia może wymagać zgodnej wersji kodu.
- Cofnij_aktualizacje.bat – po potwierdzeniu COFNIJ wraca do poprzedniego kodu i bazy sprzed aktualizacji; najpierw zabezpiecza aktualną bazę. Późniejsze operacje pozostaną tylko w nowej kopii, nie zostaną scalone automatycznie.
- Informacje.bat – pokazuje ścieżkę, commit, adres i stan serwera.
- Dane\budget.sqlite – wspólna baza poza kodem. Backup\ – kopie. Wersje\ – osobne wydania kodu. server.log – logi uruchomienia. Nie publikuj tych plików na GitHubie.

Internet jest potrzebny podczas instalacji i aktualizacji. Później instytucjonalny panel działa lokalnie, bez MySQL. GitHub Pages nadal ma własną, niezależną bazę demonstracyjną. Nie przenosimy automatycznie danych z IndexedDB. Stary osobisty budżet MySQL nie jest częścią tego instalatora.

## Bezpieczeństwo i awarie
Serwer słucha wyłącznie na 127.0.0.1, więc nie wystawiaj portu do internetu. Do prezentacji można przełączać konta na swoim komputerze. Dostęp z innych urządzeń wymaga osobnego wdrożenia HTTPS i zabezpieczeń. To nie jest zatwierdzona produkcyjna instalacja uczelni.

Domyślnie katalog instalacji należy do bieżącego użytkownika Windows. Ustaw HOMEBUDGET_HOME tylko jeśli świadomie wybierasz inny katalog na lokalnym dysku. Nie umieszczaj go w synchronizowanym folderze ani w repozytorium. Kopie nie są szyfrowane, nie są automatycznie usuwane i znajdują się na tym samym dysku; ważne kopie skopiuj na zabezpieczony nośnik. Kontroler aktualizacji jest kopiowany podczas instalacji; sam aktualizuje kod aplikacji, nie własny plik. Przed aktualizacją zamknij dodatkowe okna użytkowników. Nie uruchamiaj drugiego serwera z tym samym plikiem SQLite.

Jeśli port 3000 jest zajęty, instalator niczego obcego nie zatrzyma. Sprawdź server.log. Plik server.running chroni przed równoczesnym uruchomieniem serwera i zmianą bazy w trakcie zamykania. Jeżeli po awarii nadal istnieje blokada serwera, upewnij się, że proces o zapisanym PID nie działa; kontroler usuwa blokadę tylko dla nieistniejącego procesu. Jeżeli aktualizacja została przerwana i istnieje pending.json, uruchom Cofnij_aktualizacje.bat. Gdy po awarii pozostał katalog .operation-lock, upewnij się, że nie działa żaden skrypt zarządzający, i dopiero wtedy usuń sam katalog blokady. Nie usuwaj Dane, Backup ani state.json. Jeżeli instalacja nie wystartowała po zapisaniu stanu, użyj Uruchom.bat po rozwiązaniu problemu. Kopie wykonane przez kontroler przywracaj poleceniem Przywroc_kopie.bat. Kopie spoza katalogu Backup wymagają odrębnej procedury administracyjnej.

## Jednorazowe odświeżenie starego aktualizatora (wersja z rejestrem faktur)
Po zwykłej aktualizacji do nowej wersji dotychczasowe instalacje nadal mogą mieć stary plik local/manager.mjs w katalogu HomeBudget. Aby przejść na blokadę SQLite, zakończ wszystkie skrypty BAT, uruchom `Zatrzymaj.bat` i upewnij się, że nie ma niedokończonej aktualizacji (`pending.json`). Następnie w PowerShell uruchom poniższe polecenia (domyślny katalog instalacji):

```powershell
$root = Join-Path $env:LOCALAPPDATA 'HomeBudget'
$state = Get-Content -Raw (Join-Path $root 'state.json') | ConvertFrom-Json
& node (Join-Path $root ('Wersje\'+$state.active+'\local\manager.mjs')) refresh-controller
```

Po komunikacie `Aktualizator odświeżony.` uruchom `Uruchom.bat`. Nie pokazuj zawartości state.json innym osobom (zawiera lokalny token kontrolny). Nowy aktualizator używa `.operation-lock.sqlite` — to osobny plik synchronizacji; nie usuwaj go. Blokada transakcji zwalnia się automatycznie po zakończeniu procesu. Nie oznacza to automatycznego cofania nieukończonych migracji. Jeśli istnieje `pending.json`, najpierw zakończ odzyskiwanie poprzedniej wersji według instrukcji. Dawny katalog `.operation-lock` nie zawiera informacji o właścicielu, dlatego nowy aktualizator nie usuwa go samodzielnie: po restarcie komputera i sprawdzeniu, że nie pracuje żaden stary skrypt, można usunąć tylko ten katalog. Nie uruchamiaj równolegle starych kopii aktualizatora. Kolejne udane aktualizacje automatycznie odświeżają stabilny plik aktualizatora.

## Poczta systemowa
Konfiguracja i procedura awaryjna: [INSTRUKCJA-POCZTA.md](INSTRUKCJA-POCZTA.md). Poczta.json umieść w stabilnym katalogu instalacji, nigdy w repozytorium ani katalogu Wersje. Po zmianie konfiguracji zatrzymaj i uruchom serwer.
