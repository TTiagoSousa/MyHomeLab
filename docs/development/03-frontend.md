# Frontend

`apps/frontend` — React 19, Vite, TypeScript and plain SCSS. No Tailwind, no state library,
no react-query: data lives in small hooks on top of axios.

## Layout

```
apps/frontend/src/
├── main.tsx            provider tree (Router → Theme → Alert → Navigation → Auth)
├── App.tsx             two routes: the public login page and everything else
├── Routes/             private routes and legacy redirects
├── Authentication/     route guards: Authentication_Check, Admin_Check, Guest_Check
├── Contexts/           Auth, Theme, Navs, Alert
├── Hooks/              one hook per resource, grouped by domain
├── Pages/
│   ├── Public/         login
│   └── Private/        Today, Services, Assistant (+ Team, Settings), Apps, Servers,
│                       Projects (board), Todos, Calendar, Mail, Schedules, Workflows, Docs, Health,
│                       Notifications, Help, Admin, Settings
├── Components/         shared UI (modals, inputs, buttons, charts, error boundary…)
├── Containers/         header and sidebar navigation
├── Service/            httpService (axios, withCredentials) and endPoints
├── Styles/             colours, mixins, fonts
├── Constants/          UI constants (some built on @myhomelab/shared)
├── config/             URLs and cookie helpers
└── i18n/               i18next setup and locales/<language>/<namespace>.json
```

Private pages render inside `Main`, which draws the sidebar and wraps the routes in an
error boundary, so a crash in one page shows a retry message instead of a blank app. The
heavier pages (health dashboards, Docs, Todos, Assistant, Team, Admin and all the Apps
pages) are lazy-loaded behind one `Suspense` in `Private_Routes`, to keep the main bundle
small. After an update, an open tab asking for a chunk that no longer exists reloads itself
once (`vite:preloadError` in `main.tsx`, at most once every 10 seconds).

**Email** (`Pages/Private/Mail/`, route `/MyHomeLab/Email`, namespace `mail`, hooks in
`Hooks/Mail/`) is a Gmail client in the Daily group of the menu, with the inbox unread count as
a badge (`useMailUnread`, every 2 minutes and on `mail:changed`). Three columns: folders and labels
(a collapsible tree by `/`, starting at each account's email when all accounts are shown —
opening a label switches the view to that account; with a filter box; only the labels shown get their unread numbers, from
`/mail/labels/counts`; create, rename, recolour, delete), the conversation list (multi-select bulk bar, infinite
loading, one inbox for every account with an account filter) and the reading panel. HTML emails
are sanitised with DOMPurify and shown in a sandboxed iframe without scripts, sized to their content;
remote images are blocked until "Show images". In the dark theme an HTML email is shown dark (the
iframe document is inverted with `invert(1) hue-rotate(180deg)` and images re-inverted, its base
colours picked so the result matches the theme); "View original" shows it as sent and is remembered
per sender (`localStorage['mail:original']`). Quoted replies (Gmail, Apple, Outlook) and `>` lines in
plain text are hidden behind "Show quoted text". The composer (reply, reply all, forward, new) sends attachments as
multipart. "Ask Jarvis" leaves a prompt in `sessionStorage` (`assistant:ask`), which the Assistant
puts in its input. Shortcuts: `j`/`k`, `e` archive, `r` reply, `#` trash, `c` compose, `Esc`.

The agents team page is labelled **Team** in the interface (`nav:menu.workflow`) but keeps
its route, `/MyHomeLab/Assistant/Workflow`. **Workflows** (`Pages/Private/Workflows/`,
namespace `workflows`, hooks in `Hooks/Workflows/`) is a separate area in the Jarvis group of
the menu:

| Route | What |
|---|---|
| `/MyHomeLab/Workflows` | list with tabs Workflows / Runs / Agenda; the Workflows tab is a table (name, trigger with its icon, step icons, last run); `?project=<id>` filters by project (`none` = without a project), which is how the Projects page's Workflows button opens it |
| `/MyHomeLab/Workflows/:workflowId` | full-height editor with two modes: edit (full-width `Workflow_Canvas` on `@xyflow/react`, themed with the site tokens, an **Add step** button and a Settings drawer with `Workflow_Settings`) and runs (`Runs_List`, `Run_View`: the path taken lit on the graph, a timeline and each node's output) |

- `Node_Picker`: searchable drawer — Apps (Gmail with its actions grouped), MyHomeLab, Quick AI,
  Your team (each agent in its colour), Flow (If, Switch, Filter, For each, Wait, Stop).
  `nodeCatalog.ts` describes the types, their ports and the problems that block running or
  turning a workflow on (`nodeProblems`). Each app node has its own `<app>Catalog.ts` (for example
  `zigbeeDongleCatalog.ts`, the read-only SONOFF Dongle node, and `netbirdCatalog.ts`, the read-only
  NetBird node). The Ping step's **Chosen apps** mode
  picks an app type and all or some of its connected apps wherever they run, which is how a house
  device without a server, such as the dongle, gets its colour in the Structure.
- The editor keeps an undo history (Ctrl+Z / Ctrl+Shift+Z), saves with Ctrl+S, duplicates with
  Ctrl+D, copies and pastes steps, lays them out (**Arrange**) and shows a minimap. It warns
  before leaving with unsaved changes. Steps that write show a pencil, steps with problems a "!".
- `Node_Editor`: three columns — Input (draggable data tokens from upstream nodes), Parameters
  (`Node_Params`) and Output (**Simulate**, a dry run by default; steps that write also have
  **Run for real**, with a confirmation).
  `useWorkflowTesting` calls `/samples` and `/test-node`.
- `Node_Icon` draws the app and agent icons (`Assets/Icons/Spark`, `Branch`); `useAgentNames`
  also returns each agent's `color`.

`@xyflow/react` (MIT) is only imported by the Workflows pages. `lucide-react` (ISC) gives the
workflow tag icons (`Components/Tag_Icon/tagIcons.ts`, a curated list); the rest of the app keeps
its own icons in `Assets/Icons`. The Workflows list filters by project, tag, state, trigger and app
(all in the URL).

Below 900 px wide the sidebar becomes a drawer: a top bar with a menu button opens it over
the page, and it closes when you navigate or tap outside. Wide tables scroll inside their
own box instead of the page.

Pages use a few small rules so stale answers never win:

- Hooks that load something per id or filter (conversation, server, doc search, agent logs)
  keep the answer together with the id it belongs to and only apply it while that id is
  still the current one — no `AbortController`.
- A route that changes id without remounting (`/MyHomeLab/Projects/:taskId`) is keyed by
  the id, so drafts never carry over to another task.
- Polling (notification count, service monitors, server dashboard) skips hidden tabs and
  refreshes when the tab becomes visible again.
- A `401` outside `/auth/*` means the session expired: the app goes to the login page with
  `?from=<path>` and, after signing in, returns there (only `/MyHomeLab…` paths).

## Talking to the API

- `Service/httpService.ts` is an axios instance with `baseURL` from `VITE_API_URL` and
  `withCredentials: true` (the session is an httpOnly cookie).
- `Service/endPoints.ts` mirrors every backend route. Add new routes there.
- In production the build uses `VITE_API_URL=/api`, so the frontend and API share an origin.

## Hooks

Hooks follow one simple shape — `useState`, an async `fetchX`, called from a `useEffect`,
with `try/catch` setting an error message:

```ts
export const useConnectedAccounts = (provider?: ConnectionProvider) => {
  const [connectedAccounts, setConnectedAccounts] = useState<ConnectedAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchConnectedAccounts = async () => {
    setLoading(true);
    try {
      const response = await http.get(End_Points.Connected_Account_Endpoint(), { params: { provider } });
      setConnectedAccounts(response.data);
      setError('');
    } catch (error: any) {
      setError(error.response?.data?.message || error.message || i18n.t('common:errors.generic'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchConnectedAccounts();
  }, [provider]);

  return { connectedAccounts, loading, error, fetchConnectedAccounts };
};
```

Keep it that simple: no `useCallback`, no cancellation flags, no composite cache keys.

## Code style

- **No comments in frontend code** (`.ts`, `.tsx`, `.scss`). The code must read on its own,
  with clear names. Only directives stay (`eslint-disable`, `/// <reference>`).
- **Naming**: components and their files in `Pascal_Snake_Case`
  (`Email_Rule_Form_Modal.tsx`), a sibling `.scss` with the same name, CSS classes prefixed
  with the component (`.Email_row_expand_actions`), props types `Name_Props`, endpoints
  `Name_Endpoint`, hooks `useCamelCase`.
- Small files: split a component when it grows instead of adding sections.
- Colours come from the theme tokens in `Styles/Colors`; light and dark themes are both
  supported. Colours that are the same in both themes (the health status palette) live in
  the `$fixed` map of `Tokens.scss` as `--health-*` variables.
- Breakpoints: use the names in `Styles/Breakpoints.scss` (`$narrow` 560px, `$compact`
  700px, `$tablet` 900px, `$laptop` 1100px) with `@use '…/Styles/Breakpoints.scss' as
  Breakpoint;` instead of writing the width again.
- **Modals** render inside `Components/Modals/Modal_Shell`: it keeps the component's own
  overlay and panel classes (so the look is unchanged) and adds `role="dialog"`, closing on
  Escape and on a click outside (not while `busy`), keeps Tab inside the panel and returns
  focus to where it was. A dropdown open inside a modal takes the first Escape.
- A delete that asks "are you sure?" on the same button (click, then click again; leaving
  the button cancels) uses `Components/Buttons/Confirm_Button`.
- Clickable elements that are not a `<button>` get a role, `tabIndex` and
  `onKeyDown={activateOnKey(action)}` (`Service/activateOnKey.ts`, Enter and Space);
  icon-only buttons get an `aria-label`.

## Internationalisation

The interface ships in **pt-PT** (source), **en** and **es**, using i18next.

- Strings live in `src/i18n/locales/<language>/<namespace>.json`, one namespace per area
  (`common`, `nav`, `auth`, `ui`, `services`, `email`, `assistant`, `settings`, `admin`,
  `system`, `servers`, `notifications`, `help`, `health`, `docs`, `schedules`, `tasks`,
  `todos`, `workflows`, …).
- **The three files of a namespace always have the same keys.**
- **Never hard-code visible text in JSX.** Add a key in all three languages.
- In components: `const { t } = useTranslation('<ns>')`.
- Outside components: `i18n.t('<ns>:key')` (import from `src/i18n`).
- Dates: `toLocaleDateString(dateLocale())`.
- The language is chosen in Settings → Language and stored in the browser, like the theme.
  Only the active language is downloaded (the app renders once it is loaded); pt-PT, the
  fallback, follows in the background, and switching language loads the new one first.
- API error messages and assistant replies come from the backend in Portuguese; where the
  backend sends an error `code`, translate the code instead of showing the message.

## Lint and build

```bash
npm run lint             # from the root: backend + frontend
npm run build            # from the root: shared → backend → frontend
npm run dev:frontend     # Vite on http://localhost:5180 (strictPort)
```


### Styles: Jarvis and Business

The site has two looks over the same tokens. **Jarvis** is the original HUD (cyan, grid, Rajdhani). **Business** (`Styles/Business.scss`, the default) adds the `Business_Style` class on `body` next to `Dark_Mode`/`Light_Mode`: Inter, a calm blue accent, neutral greys, light shadows and no HUD decoration. The choice is saved in `localStorage` (`style`) by `ThemeContext` and picked in Settings → Appearance; the mode (light, dark or auto, re-checked every minute) is read before the first paint and `isDark` tells components which one is showing. Inter is only loaded for Business. Labels and headings use `--label-transform` / `--label-tracking` (uppercase and tracked in Jarvis, normal in Business) and numbers `--font-data`. Font families are CSS variables (`--font-sans`, `--font-hud`, `--font-mono`, `--font-label`), so components need no changes.
