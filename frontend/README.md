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
2. Go to **Project settings → General → Your apps**. If there is no storefront web app, click **Add app → Web (</>)**, enter an app nickname, and click **Register app**. Under **SDK setup and configuration**, choose **Config** and copy the settings below. Storage bucket and messaging sender ID are optional for Google sign-in.
3. Go to **Authentication** under **Build** or **Security**, depending on the console layout. Click **Get started** if prompted. Open **Sign-in method → Add new provider → Google**, turn on **Enable**, select the **Project support email**, and click **Save**.
4. Open **Authentication → Settings → Authorized domains → Add domain**. Enter the storefront's production hostname and any staging hostname you use. For local testing, add `localhost` if it is missing. Enter hostnames without a protocol, path, or port.

| Firebase Web config | Frontend environment variable |
| --- | --- |
| `apiKey` | `VITE_FIREBASE_API_KEY` |
| `authDomain` | `VITE_FIREBASE_AUTH_DOMAIN` |
| `projectId` | `VITE_FIREBASE_PROJECT_ID` |
| `storageBucket` | `VITE_FIREBASE_STORAGE_BUCKET` |
| `messagingSenderId` | `VITE_FIREBASE_MESSAGING_SENDER_ID` |
| `appId` | `VITE_FIREBASE_APP_ID` |

For production, add `frontend-ropi.vercel.app` to the Firebase project's authorized domains. In Vercel, open the `frontend-ropi` project's environment settings, add the `VITE_FIREBASE_*` variables to Production, and redeploy so Vite includes them in the storefront bundle. The Go API verifies Firebase tokens with Google's public signing keys. It defaults to the `pitor-ecommerce` project. For a storefront using another Firebase project, set the matching `FIREBASE_PROJECT_ID` on Render.

For local development, use `frontend/.env` or `frontend/.env.local` for the `VITE_FIREBASE_*` settings and set `FIREBASE_PROJECT_ID` in `backend/.env` when using a different project. For Compose, put the `VITE_FIREBASE_*` settings in the repository root `.env` and run `docker compose up --build` from the repository root.

Google sign-in switches to a redirect if the browser blocks the popup. After Firebase signs you in, Pitor connects to the Go API in the background. You can review your cart and enter shipping details while checkout connects. Saving addresses, reserving stock, placing orders, and accessing order history or admin tools require a Pitor session. If the connection fails, use **Retry connection**.

Email/password sign-in and registration use Pitor's existing account system. Use your Pitor password if your Google email already belongs to a Pitor account.

[Firebase Google sign-in documentation](https://firebase.google.com/docs/auth/web/google-signin) · [Authorized domains documentation](https://firebase.google.com/docs/auth/web/email-link-auth#send_an_authentication_link_to_the_users_email_address)
