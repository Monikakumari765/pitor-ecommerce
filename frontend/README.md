# React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and Oxlint's TypeScript related rules in your project.

## Enable Google sign-in

1. Open the [Firebase Console](https://console.firebase.google.com/) and select or create a project.
2. Go to **Project settings → General → Your apps**. If there is no storefront web app, click **Add app → Web (</>)**, enter an app nickname, and click **Register app**. Under **SDK setup and configuration**, choose **Config** and copy the four values below.
3. Go to **Authentication** under **Build** or **Security**, depending on the console layout. Click **Get started** if prompted. Open **Sign-in method → Add new provider → Google**, turn on **Enable**, select the **Project support email**, and click **Save**.
4. Open **Authentication → Settings → Authorized domains → Add domain**. Enter the storefront's production hostname and any staging hostname you use. For local testing, add `localhost` if it is missing. Enter hostnames without a protocol, path, or port.

| Firebase Web config | Frontend environment variable |
| --- | --- |
| `apiKey` | `VITE_FIREBASE_API_KEY` |
| `authDomain` | `VITE_FIREBASE_AUTH_DOMAIN` |
| `projectId` | `VITE_FIREBASE_PROJECT_ID` |
| `appId` | `VITE_FIREBASE_APP_ID` |

Copy `.env.example` to `.env.local` in `frontend` for local Vite development. For hosted builds, set these four variables in the frontend build environment. Set `FIREBASE_API_KEY` and `FIREBASE_PROJECT_ID` in the Go server environment to the matching values from the same Firebase project. Keep the backend's existing `JWT_SECRET`. Restart the local servers or redeploy the backend and rebuild the storefront. For Compose, run `docker compose --env-file frontend/.env.local up --build` from the repository root to pass the same values to both services.

Email/password sign-in and registration use Pitor's existing account system. Use your Pitor password if your Google email already belongs to a Pitor account.

[Firebase Google sign-in documentation](https://firebase.google.com/docs/auth/web/google-signin) · [Authorized domains documentation](https://firebase.google.com/docs/auth/web/email-link-auth#send_an_authentication_link_to_the_users_email_address)
