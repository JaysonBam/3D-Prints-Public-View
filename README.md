# MISC Printing Status Viewer

Standalone public status viewer for student-facing project links. It reads public project status through Supabase and renders a lightweight project/parts collection view.

Students can open a public link for a project and see the current overall status, submission date, payment and collection messaging, total estimated cost, and a per-part breakdown with print progress, materials, printer assignment, thumbnails, and collection barcode access when applicable.

## Commands

```powershell
npm run dev
npm run lint
npm run build
```

## Environment

Copy `.env.example` to `.env` and provide:

```powershell
VITE_SUPABASE_URL=...
VITE_SUPABASE_ANON_KEY=...
```

This app has its own `package.json` because it can be deployed separately from the staff workstation app.
