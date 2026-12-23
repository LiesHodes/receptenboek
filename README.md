# Receptenboek

Een installeerbare app (PWA) om recepten te bewaren, om te rekenen en te delen. Werkt op iPhone, iPad, Mac, Android en Windows, ook zonder internet.

- **[Installeren en instellen](docs/INSTALLATIE.md)**: online zetten, Supabase koppelen en de app op elk apparaat installeren.
- **[Hoe het werkt](docs/ARCHITECTUUR.md)**: opbouw, database, beveiliging en delen.
- **[Verbeteringen](docs/VERBETERINGEN.md)**: fouten die in de oude app zaten en wat er is veranderd.

## Voor ontwikkelaars

De app staat in `app/` en heeft geen bouwstap. Lokaal openen op http://localhost:8080:

```bash
npm start
```

Tests (rekenkern, toegangsregels in een echte Postgres, controle op geheime sleutels):

```bash
npm ci
```

```bash
npm test
```
