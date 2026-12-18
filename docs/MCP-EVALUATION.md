# Bewertung: Ein MCP-Server für Semmelpost

> Stand: 18.12.2026. Recherche und Bewertung, noch keine Umsetzung. Frage: Lohnt sich ein MCP-Server, über den eine
> Bäckerei mit einem KI-Assistenten (Claude, ChatGPT, …) ihre Zahlen und ihr Sortiment auswertet, Social-Media-Beiträge
> entwirft und sie vielleicht sogar vom Agenten posten lässt? Wie würde die Anmeldung funktionieren?
> Rechtliche Punkte sind **keine Rechtsberatung**.

## Kurz gesagt

| Teil | Urteil | Warum |
| --- | --- | --- |
| **Auswertung lesen** (Kennzahlen, Rangliste, Wochentage, Planung) | **sinnvoll, mittlerer Aufwand** | Die Rechenlogik gibt es schon rein und getestet (`src/lib/auswertung.ts`). Der Server gibt nur Summen heraus, keine Namen oder Adressen. |
| **Beiträge entwerfen** (Anlass, Text, fertiges Bild) | **sinnvoll, mittlerer Aufwand** | Texte und Anlässe stehen in `src/shared/` (`beitraege.ts`, `werbekalender.ts`). Das Bild zeichnet heute nur der Browser (`src/lib/bild.ts`). Dafür braucht es einen Weg auf dem Server. |
| **Selbst posten zu Instagram/Facebook** über eine eigene Meta-App | **heute nicht empfohlen** | App Review, Unternehmensverifizierung des Betreibers, Tokens je Bäckerei alle 60 Tage erneuern, Bilder unter öffentlicher URL. Das hat `PLAN-WERBUNG.md` aus denselben Gründen schon zurückgestellt. |
| **Posten über einen vorhandenen Planungsdienst** (Buffer, Metricool, Postiz) mit eigenem MCP-Server | **der einfache Weg, falls Posten gewünscht ist** | Die Bäckerei verbindet beide Server in ihrem Assistenten. Semmelpost liefert Text und Bild, der Dienst postet. Semmelpost braucht keine Meta-App und speichert keine Meta-Tokens. |
| **Vollautomatisch posten, ohne dass jemand bestätigt** | **nein** | Falsche Preise, Termine oder Allergen-Aussagen gingen ungeprüft an die Öffentlichkeit, und Prompt-Injection könnte den Agenten umlenken. Jeder Post braucht ein ausdrückliches OK eines Menschen. |
| **Anmeldung** | **machbar, aber das aufwendigste Stück** | MCP verlangt OAuth 2.1 mit eigenem Autorisierungsserver. Firebase Auth ist keiner. Semmelpost müsste ihn selbst bauen oder einen Dienst dazunehmen. |

**Empfehlung:** Zuerst ein **lokaler Prototyp** (stdio, nur Emulator und Demo-Bäckerei) mit Lese-Werkzeugen und
Beitragsentwürfen. Damit lässt sich ohne Risiko prüfen, ob die Antworten einer Bäckerei wirklich mehr bringen als
die Reiter „Auswertung“ und „Werbung“. Einen öffentlichen Remote-Server mit OAuth erst bauen, wenn Bäckereien danach
fragen. Posten nie selbst über Meta, sondern höchstens über einen Planungsdienst, und immer erst nach Bestätigung.

Die größte offene Frage ist nicht technisch: **Wie viele kleine Bäckereien arbeiten überhaupt mit einem KI-Assistenten,
der eigene Connectors einbinden kann?** Für alle anderen bleiben die Reiter in der Verwaltung der Weg. Der MCP-Server
wäre ein Zusatz für wenige, kein Ersatz.

## 1. Was MCP hier bedeuten würde

Das Model Context Protocol verbindet KI-Assistenten mit fremden Diensten. Ein **Remote-MCP-Server** steht im Internet
(Streamable HTTP), die Bäckerei trägt seine Adresse in ihrem Assistenten ein und meldet sich über OAuth an. Claude
verbindet sich dabei aus der Cloud von Anthropic, nicht vom Gerät der Bäckerei. Der Server muss also öffentlich
erreichbar sein ([Claude – Connectors, Authentifizierung](https://claude.com/docs/connectors/building/authentication)).

Der Server bietet **Werkzeuge** an (Funktionen mit Parametern, die der Assistent aufruft). Seit Januar 2026 gibt es
dazu die offizielle Erweiterung **MCP Apps**: Ein Werkzeug kann eine eigene Oberfläche mitbringen, die der Assistent in
einem abgeschotteten iframe im Chat zeigt, z. B. eine Vorschau des Beitrags mit Knopf „So posten“
([MCP-Blog – MCP Apps](https://blog.modelcontextprotocol.io/posts/2026-01-26-mcp-apps/)). Claude unterstützt das im Web
und am Desktop. ChatGPT sollte laut Ankündigung folgen.

### Vorbilder

- **Square** betreibt einen offiziellen Remote-MCP-Server mit OAuth (`https://mcp.squareup.com/mcp`), über den
  Händler:innen in Claude ihre Daten in natürlicher Sprache abfragen
  ([Square – MCP Server](https://developer.squareup.com/docs/mcp)). Das ist am nächsten an dem, was Semmelpost wäre:
  ein Kassensystem bzw. Bestellsystem, das kleinen Betrieben ihre eigenen Zahlen erklärt.
- Für **Toast** (Gastro-Kasse) gibt es nur Server aus der Community, schreibgeschützt, mit Berichten zu Umsatz und
  Personal. Metabase weist darauf hin, dass deren Summen von den Berichten der Kasse abweichen können, weil diese weitere
  Buchungsregeln anwendet ([Metabase – Kassensysteme](https://www.metabase.com/integrations/point-of-sale)). Für uns heißt
  das: Der MCP-Server muss **dieselben** Funktionen wie der Reiter „Auswertung“ nutzen, sonst widersprechen sich die Zahlen.
- **Buffer, Metricool, Postiz, Ayrshare** haben gehostete MCP-Server zum Planen und Posten auf Instagram, Facebook
  und anderen Netzen, meist mit OAuth. Postiz ist Open Source und selbst zu betreiben
  ([Buffer MCP](https://buffer.com/mcp), [SocialPilot – Vergleich](https://www.socialpilot.co/insights/best-social-media-mcp-servers),
  Vergleiche stammen von Anbietern, also nicht unabhängig).
- **Meta** hat offizielle MCP-Server für Werbeanzeigen und für Entwicklerwerkzeuge, aber keinen zum Posten gewöhnlicher
  Beiträge auf Seiten oder Instagram (Stand der gefundenen Quellen,
  [Meta – MCP](https://developers.facebook.com/documentation/mcp),
  [Meta Ads MCP](https://developers.facebook.com/blog/post/2026/07/16/meta-ads-mcp-server/)).

## 2. Anwendungsfälle für eine Bäckerei

Was eine Inhaberin fragen könnte, und welches Werkzeug es beantwortet:

| Frage | Werkzeug | Vorhandene Logik |
| --- | --- | --- |
| „Wie lief der November gegen den Oktober?“ | `kennzahlen(zeitraum)` | `kennzahlen`, `veraenderung`, `fensterFuer` in `src/lib/auswertung.ts` |
| „Was verkauft sich schlecht? Soll ich die Dinkelweckerl streichen?“ | `rangliste(zeitraum)`, `produkt(id)` | `produkte`, `produktVerlauf`, `wochentage` |
| „Wie viel muss ich für Samstag backen, Abos eingerechnet?“ | `planung(tage)` | `planung` |
| „Lohnt sich der Dienstag als Liefertag?“ | `wochentage(zeitraum)` | `wochentage`, `liefertageIn` |
| „Woher kommen meine Bestellungen?“ | `postleitzahlen(zeitraum)` | `zaehle` |
| „Was steht in den nächsten Wochen an, worüber ich posten sollte?“ | `werbekalender(wochen)` | `src/shared/werbekalender.ts` |
| „Mach mir einen Beitrag: Krapfen ab Montag, mit meinem Foto von gestern.“ | `fotos()`, `beitragEntwerfen(art, eingabe, foto, format)` | `beitrag`/`saisonBeitrag` in `src/shared/beitraege.ts`, Fotos über `functions/src/fotos.ts` |
| „Schreib mir den Text dazu für Instagram und Facebook.“ | kein Werkzeug nötig | Der Assistent formuliert selbst, auf Grundlage der Fakten aus `beitragEntwerfen`. |

Der eigentliche Mehrwert gegenüber den Reitern: **Fragen verknüpfen** („Seit wir den Freitag eingeführt haben, sind die
Samstagsbestellungen gesunken?“) und **aus Zahlen direkt einen Beitrag machen** („Die Topfengolatschen laufen gut,
mach einen Beitrag dazu“). Beides kann die Oberfläche nicht. Was die Reiter schon gut zeigen (die Planungstabelle
für morgen), wird über einen Chat eher umständlicher.

Bewusst **nicht** als Werkzeug: Bestellungen mit Namen und Adressen, die Tourliste, E-Mails der Kundschaft. Siehe
Abschnitt 5.

## 3. Anmeldung und Berechtigungen

### Was die MCP-Spezifikation verlangt

- Der MCP-Server ist ein **OAuth-2.1-Ressourcenserver**. Er veröffentlicht unter `/.well-known/oauth-protected-resource`
  (RFC 9728), welcher Autorisierungsserver für ihn zuständig ist. Das ist seit der Fassung 2025-11-25 Pflicht
  ([MCP – Authorization 2025-11-25](https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization)).
- Der Ablauf ist Authorization Code mit **PKCE**. Das Token ist an **diesen** Server gebunden (Resource Indicators,
  RFC 8707). Der Server darf nur Tokens annehmen, die für ihn ausgestellt wurden, und darf sie nie an andere
  Dienste weiterreichen („token passthrough“ ist verboten,
  [MCP – Security Best Practices](https://modelcontextprotocol.io/specification/2026-07-28/basic/security_best_practices)).
- **Wie sich der Assistent beim Autorisierungsserver anmeldet:** Empfohlen sind seit 2025-11-25 **Client ID Metadata
  Documents** (CIMD): Die `client_id` ist eine HTTPS-Adresse, unter der der Assistent seine Daten veröffentlicht. Die
  Fassung 2026-07-28 erklärt **Dynamic Client Registration** für veraltet, es funktioniert aber vorerst weiter
  ([MCP-Blog – 2026-07-28](https://blog.modelcontextprotocol.io/posts/2026-07-28/),
  [WorkOS – Zusammenfassung](https://workos.com/blog/mcp-2026-spec-agent-authentication)). Wer heute baut, unterstützt
  CIMD und, für ältere Assistenten, DCR. Welche Wege Claude und ChatGPT gerade unterstützen, vor dem Bau prüfen.
- Für Claude muss `https://claude.ai/api/mcp/auth_callback` als Rücksprungadresse erlaubt sein; Claude Code nutzt eine
  Loopback-Adresse ([Claude – Authentifizierung](https://claude.com/docs/connectors/building/authentication)).

### Das Problem mit Firebase

**Firebase Auth ist kein OAuth-Autorisierungsserver.** Es stellt ID-Tokens für die eigene App aus, aber keine Tokens
für fremde Clients mit Zustimmungsseite, Scopes und Refresh. Die gefundenen Praxisberichte nutzen Firebase deshalb nur
für die Anmeldung der Person und stellen die OAuth-Tokens selbst aus
([Securing your MCP server with Firebase Auth](https://dev.to/dalenguyen/securing-your-mcp-server-with-firebase-auth-a-production-walkthrough-53j7)).
Google selbst verlangt bei seinen eigenen MCP-Servern vorregistrierte Clients
([Google Cloud – MCP-Authentifizierung](https://docs.cloud.google.com/mcp/set-up-authentication-mcp-servers)).

Zwei Wege:

1. **Eigener kleiner Autorisierungsserver in den Functions.** Passt zum Projekt (kein weiterer Auftragsverarbeiter,
   kostenlos), ist aber sicherheitskritischer Code. Das TypeScript-SDK von MCP bringt Bausteine für die Endpunkte mit.
2. **Ein Dienst wie Auth0, Descope, WorkOS oder Stytch** als Autorisierungsserver, Firebase als Identitätsanbieter
   dahinter. Weniger eigener Code, aber Kosten ab einer gewissen Zahl Nutzer:innen und ein weiterer
   Auftragsverarbeiter im AVV.

Für ein kostenloses Open-Source-Projekt spricht mehr für Weg 1, **wenn** der Server überhaupt kommt.

### So sähe der Ablauf mit eigenem Autorisierungsserver aus

```
Assistent ──► mcp.semmelpost.at/mcp            401 + Verweis auf /.well-known/oauth-protected-resource
Assistent ──► semmelpost.at/oauth/authorize    (PKCE, resource=https://mcp.semmelpost.at/mcp)
Browser   ──► Zustimmungsseite in Semmelpost   Anmelden mit Firebase Auth (wie /verwaltung),
                                               Bäckerei wählen (ein Konto kann mehrere haben, `konten/`),
                                               Bereiche ankreuzen, „Erlauben“
Function  ──► Code → Token                     Token opak, in Firestore nur als SHA-256-Hash (wie Links mit Schlüssel)
Assistent ──► Werkzeugaufruf mit Bearer-Token
MCP-Server ─► Token-Hash nachschlagen → uid, baeckereiId, Bereiche
            ─► Bäckerei-Dokument laden → mitgliedschaftAus(uid) → darf(…) für DIESE Bäckerei
```

Bausteine im Sinne von `AGENTS.md`:

- **Neue Collection `mcpZugaenge/`** (Hash des Tokens und des Refresh-Tokens, uid, baeckereiId, Bereiche, Client,
  angelegt, zuletzt benutzt, Ablauf), **nur von Functions geschrieben**. Gehört in die Liste „Was nur eine Function
  schreiben darf“ und bekommt einen Regeltest.
- **Token gilt für genau eine Bäckerei.** Jeder Aufruf prüft erneut die Mitgliedschaft im Dokument der Bäckerei. Wird
  jemand aus dem Team entfernt, verliert sein Token sofort die Wirkung, weil die Rechte nicht im Token stehen. Fall in
  `tests/emulator/trennung.test.ts` mit der Inhaberin einer anderen Bäckerei.
- **Bereiche (Scopes) an die vorhandenen Rechte gekoppelt** (`src/shared/rechte.ts`):
  - `auswertung:lesen` – verlangt `bestellungen` (so ist es heute auch für die Auswertung in `firestore.rules`)
  - `beitraege:entwerfen` – für das ganze Team, wie der Reiter „Werbung“
  - `fotos:lesen` – Mitgliedschaft, wie `fotosAuflisten`
  - später `beitraege:posten` – nur Inhaber:in oder ein neues Recht
- **„Verbundene Assistenten“ in der Verwaltung:** Liste der Zugänge mit „Trennen“. Refresh-Tokens rotieren, Zugriffstoken
  kurz (z. B. eine Stunde), Zugang verfällt nach 90 Tagen ohne Nutzung (Schritt in `regelmaessig`).
- **Drossel** pro Token über `functions/src/drossel.ts`, App Check passt hier nicht (der Aufrufer ist kein Browser).
- **Betrieb:** Der Server kann als HTTP-Function (Cloud Run) laufen. Die Fassung 2026-07-28 macht MCP zustandslos,
  das passt zu Functions ohne Sitzungsspeicher ([Appwrite – MCP goes stateless](https://appwrite.io/blog/post/mcp-goes-stateless-in-the-2026-07-28-specification)).

### Zum Ausprobieren ohne all das

Ein **lokaler stdio-Server** (in Claude Code oder Claude Desktop eingetragen) braucht kein OAuth. Er liest mit
firebase-admin aus dem Emulator (`demo-semmelpost`) und der Demo-Bäckerei. Das reicht, um die Werkzeuge und die
Qualität der Antworten zu prüfen, ohne echte Daten (Regel „Nie echte Daten oder echte Projekte“).

## 4. Posten durch den Agenten

### Was die Plattformen verlangen

| Kanal | Offizielle Schnittstelle zum Posten | Hürden |
| --- | --- | --- |
| **Instagram** | ja, für **Profi-Konten** (Business/Creator), „Instagram API with Instagram Login“, Recht `instagram_business_content_publish` | App Review für Advanced Access, sobald die App fremden Konten dient; Bild muss **JPEG** unter einer **öffentlichen URL** liegen, die Meta selbst abruft; 50 bzw. 100 Posts je 24 h (Meta-Seiten widersprechen sich); Token 60 Tage, rechtzeitig erneuern, sonst neu anmelden ([Content Publishing](https://developers.facebook.com/docs/instagram-platform/content-publishing/), [Publishing Limit](https://developers.facebook.com/docs/instagram-platform/instagram-graph-api/reference/ig-user/content_publishing_limit), [Refresh Token](https://developers.facebook.com/documentation/instagram-platform/reference/refresh_access_token), [App Review](https://developers.facebook.com/docs/instagram-platform/app-review)) |
| **Facebook-Seite** | ja, Pages API, `pages_manage_posts` | App Review, danach je nach Recht **Unternehmensverifizierung** und Zugangsprüfung des Betreibers ([Pages API](https://developers.facebook.com/docs/pages-api/posts), [Access Verification](https://developers.facebook.com/docs/development/release/access-verification/)) |
| **Google-Unternehmensprofil** | ja, `localPosts` | API nicht öffentlich, Zugang je Google-Cloud-Projekt beantragen (bis 14 Tage), Endpunkt in der alten v4-API ([GBP – FAQ](https://developers.google.com/my-business/content/faq), [Beiträge](https://developers.google.com/my-business/content/posts-data)) |
| **WhatsApp-Kanal** | **nein**, keine offizielle Schnittstelle zum Posten gefunden | nur inoffizielle Gateways, mit Risiko für das Konto; für uns ausgeschlossen |

### Drei Wege

**A – Semmelpost postet selbst (eigene Meta-App).** Semmelpost müsste als Betreiber verifiziert werden, durch das App
Review, Tokens jeder Bäckerei verschlüsselt speichern (Secret Manager oder KMS, nicht im Klartext in Firestore) und alle
60 Tage erneuern, für jedes Bild eine kurzlebige öffentliche URL ausstellen (heute ist `fotos/` bewusst nie öffentlich),
und das Beitragsbild auf dem Server zeichnen. Dazu kommt Pflege, wenn Meta die API ändert. Für ein kostenloses
Projekt zu viel. **Nicht empfohlen**, wie schon in `PLAN-WERBUNG.md` („Später, nur bei Bedarf“).

**B – Semmelpost entwirft, ein Planungsdienst postet.** Die Bäckerei verbindet in ihrem Assistenten den
Semmelpost-Server und z. B. Buffer oder Metricool. Ablauf: „Mach einen Beitrag zu den Krapfen und plane ihn für Montag
7 Uhr“ → `beitragEntwerfen` liefert Fakten, Bild-URL und Vorschau → der Assistent schlägt den Text vor → die Bäckerei
bestätigt → das Werkzeug des Planungsdienstes legt den Post an, am besten als **Entwurf**, den die Bäckerei dort
freigibt. Semmelpost braucht keine Meta-App und hält keine Meta-Tokens. Nachteil: ein zweites Konto bei einem Dienst,
dessen Bedingungen und Preise sich ändern können. **Der vernünftige Weg, falls Posten gewünscht ist.**

**C – So wie heute.** Das fertige Bild herunterladen oder am Handy über „Teilen…“ direkt in Instagram öffnen. Mit
MCP Apps könnte die Vorschau im Chat einen solchen Knopf bekommen. Kein Risiko, aber auch keine Planung.

### Warum nicht vollautomatisch

- **Fehler gehen öffentlich raus.** Ein falscher Preis, ein falsches Datum oder ein „glutenfrei“, das nicht stimmt
  (Allergene!), steht dann im Namen der Bäckerei auf Instagram.
- **Prompt-Injection.** Der Assistent liest auch fremde Inhalte (Webseiten, Mails, Bewertungen). Eine präparierte
  Anweisung darin könnte ihn zum Posten verleiten. Darum: Werkzeuge, die posten, als „verändernd“ kennzeichnen, und
  jeder Post braucht eine Bestätigung, die an genau diesen Text und dieses Bild gebunden ist
  ([OWASP – MCP Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/MCP_Security_Cheat_Sheet)).
- **Was zulässig ist:** wiederkehrende Entwürfe, die der Agent vorbereitet (z. B. jeden Donnerstag „Bestellschluss
  morgen 18 Uhr“) und die die Bäckerei mit einem Klick freigibt.

### KI-Kennzeichnung

Seit 2. August 2026 gelten die Transparenzpflichten aus Art. 50 der KI-Verordnung, der Digital Omnibus hat daran nur
die Kennzeichnung durch Anbieter bestehender Systeme verschoben
([Goodwin](https://www.goodwinlaw.com/en/insights/publications/2026/08/alerts-technology-dpc-eu-ai-act-transparency-obligations-now-in-force),
[CMS](https://cms.law/en/aut/legal-updates/eu-ai-act-developments-key-political-agreement-on-the-digital-omnibus-on-ai-implementation-timeline-and-transparency-consultation)).
Die Beiträge von Semmelpost sind eine feste Vorlage mit einem echten Foto, keine KI-Bilder. Ein vom Assistenten
formulierter Werbetext für eine Bäckerei fällt nach unserem Verständnis nicht unter die Pflicht für Texte zu Fragen von
öffentlichem Interesse. Das vor einem Start mit Fachwissen prüfen.

## 5. Datenschutz

- **Nur Summen herausgeben.** Die Werkzeuge rechnen auf dem Server und geben dasselbe heraus wie die Auswertung heute:
  Summen, keine Namen, E-Mails oder Adressen (`AUSWERTUNG.md`, Abschnitt 2). Haushalte werden auf dem Server gezählt,
  die E-Mail verlässt ihn nicht. Postleitzahlen mit sehr wenigen Haushalten zusammenfassen (z. B. unter 3 als
  „andere“), damit niemand erkennbar wird.
- **Wer Daten an wen gibt.** Was der Server zurückgibt, landet beim Anbieter des Assistenten, den die **Bäckerei**
  gewählt hat. Bei Summen ist das unkritisch. Gäbe Semmelpost Bestellungen mit Namen heraus, würde Semmelpost
  personenbezogene Daten der Kundschaft an einen Dienst schicken, den sie nicht kennt und der nicht im AVV steht.
  Deshalb keine Werkzeuge mit Kundendaten.
- **Datenschutzerklärung und AVV** um den MCP-Server ergänzen (Zweck, Zugänge, Speicherdauer der Token-Hashes).

## 6. Was am Code zu tun wäre

| Schritt | Aufwand | Hinweis |
| --- | --- | --- |
| `src/lib/auswertung.ts` nach `src/shared/` | klein | Die Datei ist rein, importiert aber Typen aus `src/services/`. Die Typen `VerwalteteBestellung`/`VerwaltetesAbo` müssten nach `src/shared/typen.ts`, damit die Functions sie bündeln dürfen. |
| Lese-Logik als eigenes Modul `functions/src/mcp.ts` | mittel | Bekommt Firestore als Parameter (wie `bestellung.ts`), damit `tests/emulator/` es testen kann. Abfrage wie im Browser: `baeckereiId` + Bereich auf `liefertag`. |
| Beitragsbild auf dem Server | mittel bis groß | `src/lib/bild.ts` zeichnet mit dem Canvas des Browsers und lädt Schriften über `document.fonts`. Auf dem Server bräuchte es ein Canvas für Node (z. B. `@napi-rs/canvas`) und die Schriften als Dateien. Alternative: Die Vorschau zeichnet eine MCP App im Chat mit dem vorhandenen Code, nur dann fehlt das Bild für einen Planungsdienst. |
| Autorisierungsserver, Zustimmungsseite, „Verbundene Assistenten“ | groß | Abschnitt 3. Sicherheitskritisch, gründlich testen. |
| MCP-Endpunkt selbst | klein bis mittel | Offizielles TypeScript-SDK, zustandslos, als HTTP-Function in `europe-west3`. |
| Texte in `de` und `en`, Regeltests, Trennungstests | mittel | wie bei jeder neuen Function |

Grob: Prototyp lokal mit Lese-Werkzeugen und Textentwürfen **wenige Tage**; öffentlicher Server mit OAuth,
Zustimmungsseite und Tests **mehrere Wochen**; eigene Meta-Anbindung zusätzlich **Wochen plus die Wartezeit auf das
App Review**.

## 7. Vorschlag für Phasen

| Phase | Inhalt | Wann |
| --- | --- | --- |
| **0 · Prototyp** | lokaler stdio-Server gegen Emulator und Demo-Bäckerei: `kennzahlen`, `rangliste`, `produkt`, `wochentage`, `planung`, `werbekalender`, `beitragEntwerfen` (nur Fakten und Text). Mit echten Fragen ausprobieren. | jetzt, falls Interesse |
| **1 · Remote, nur lesen** | OAuth wie oben, Bereiche `auswertung:lesen` und `beitraege:entwerfen`, „Verbundene Assistenten“, Datenschutztext | wenn Bäckereien danach fragen |
| **2 · Beitrag mit Bild** | Bild auf dem Server, MCP App mit Vorschau und „Herunterladen/Teilen“ | nach Phase 1 |
| **3 · Posten** | Weg B: Hinweis auf einen Planungsdienst mit eigenem MCP-Server, Semmelpost liefert Bild-URL (kurzlebig, signiert). Eigene Meta-App nur bei deutlicher Nachfrage. | nur bei Bedarf |

Entscheidungen, die vorher fallen müssen:

1. Gibt es Bäckereien, die einen KI-Assistenten mit eigenen Connectors nutzen und das wollen? (Nachfragen, bevor
   Phase 1 beginnt.)
2. Eigener Autorisierungsserver oder ein Dienst als Auftragsverarbeiter?
3. Darf Mitarbeit den Server nutzen, und mit welchen Rechten, oder zuerst nur Inhaber:innen?

## Quellen

- MCP-Spezifikation, Autorisierung 2025-11-25 – https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization
- MCP-Blog, Fassung 2026-07-28 – https://blog.modelcontextprotocol.io/posts/2026-07-28/
- MCP, Security Best Practices – https://modelcontextprotocol.io/specification/2026-07-28/basic/security_best_practices
- WorkOS, MCP 2026 und Anmeldung von Agenten – https://workos.com/blog/mcp-2026-spec-agent-authentication
- Appwrite, MCP wird zustandslos – https://appwrite.io/blog/post/mcp-goes-stateless-in-the-2026-07-28-specification
- MCP-Blog, MCP Apps – https://blog.modelcontextprotocol.io/posts/2026-01-26-mcp-apps/
- Claude, Connectors und Authentifizierung – https://claude.com/docs/connectors/building/authentication
- Square, MCP Server – https://developer.squareup.com/docs/mcp
- Metabase, Kassensysteme und MCP – https://www.metabase.com/integrations/point-of-sale
- Firebase Auth hinter eigenem OAuth-Server (Praxisbericht) – https://dev.to/dalenguyen/securing-your-mcp-server-with-firebase-auth-a-production-walkthrough-53j7
- Google Cloud, Authentifizierung bei MCP-Servern – https://docs.cloud.google.com/mcp/set-up-authentication-mcp-servers
- Meta, Instagram Content Publishing – https://developers.facebook.com/docs/instagram-platform/content-publishing/
- Meta, Instagram Publishing Limit – https://developers.facebook.com/docs/instagram-platform/instagram-graph-api/reference/ig-user/content_publishing_limit
- Meta, Instagram Refresh Access Token – https://developers.facebook.com/documentation/instagram-platform/reference/refresh_access_token
- Meta, App Review für die Instagram API – https://developers.facebook.com/docs/instagram-platform/app-review
- Meta, Pages API Posts – https://developers.facebook.com/docs/pages-api/posts
- Meta, Access Verification – https://developers.facebook.com/docs/development/release/access-verification/
- Meta, offizielle MCP-Server – https://developers.facebook.com/documentation/mcp
- Meta, Ads MCP – https://developers.facebook.com/blog/post/2026/07/16/meta-ads-mcp-server/
- Google Business Profile API, FAQ – https://developers.google.com/my-business/content/faq
- Google Business Profile API, Beiträge – https://developers.google.com/my-business/content/posts-data
- WhatsApp-Kanäle (Content Library, nur Lesen) – https://developers.facebook.com/docs/content-library-and-api/content-library-api/guides/wa-channel-update
- Buffer MCP – https://buffer.com/mcp
- SocialPilot, Vergleich von Social-Media-MCP-Servern (Anbieterseite) – https://www.socialpilot.co/insights/best-social-media-mcp-servers
- OWASP, MCP Security Cheat Sheet – https://cheatsheetseries.owasp.org/cheatsheets/MCP_Security_Cheat_Sheet
- Goodwin, KI-Verordnung Art. 50 in Kraft – https://www.goodwinlaw.com/en/insights/publications/2026/08/alerts-technology-dpc-eu-ai-act-transparency-obligations-now-in-force
- CMS, Digital Omnibus zur KI-Verordnung – https://cms.law/en/aut/legal-updates/eu-ai-act-developments-key-political-agreement-on-the-digital-omnibus-on-ai-implementation-timeline-and-transparency-consultation
