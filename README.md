# geomistrz

Interaktywny atlas i quizy geograficzne. Aplikacja działa w przeglądarce i zapisuje wyniki w `localStorage`.

## Budowanie

Wymagany jest Node.js 24. Uruchom `node scripts/build.mjs`, aby sprawdzić pliki JavaScript i odwołania w stronie głównej, a następnie skopiować gotową witrynę do `build/`.

## GitHub Actions

Workflow **Budowanie strony** uruchamia się po wypchnięciu tagu lub ręcznie z zakładki **Actions**. Po udanym buildzie workflow publikuje stronę na GitHub Pages. Pliki można też pobrać z artefaktu **geomistrz** tego uruchomienia.
