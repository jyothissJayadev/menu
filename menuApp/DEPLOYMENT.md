# Staff website and Android releases

## Vercel

1. Open [New Project](https://vercel.com/new), select GitHub and import [jyothissJayadev/menu](https://github.com/jyothissJayadev/menu). If it is missing, configure the Vercel GitHub app to access this repository.
2. Name the project **lavino-staff**. Set Root Directory to **menuApp** and Framework Preset to **Other**. Use Node 22.x. Leave command overrides off to use the committed vercel.json. The install command is `npm ci`, the build command is `node --test tests/*.mjs && npx expo export --platform web`, and the output directory is `dist`.
3. Add the following public values under Environment Variables for Production and Preview. Preview builds using this API share live shop data.

```dotenv
EXPO_PUBLIC_PRODUCTION_API_URL=https://backendlav.atomics.design/api
EXPO_PUBLIC_MEDIA_BASE_URL=https://pub-5545170f4f694eeeb9e55c6e2d96daf6.r2.dev
```

4. Click Deploy. Verify that Production tracks main under Settings → Environments → Production. Each successful production deployment updates the same project domain. Other branches receive preview URLs. Use the generated Vercel domain or configure a custom domain under Settings → Domains.

Vercel builds the web app directly from GitHub. No Vercel tokens are needed in Actions. GitHub Actions runs lint, tests and Expo exports separately and retains the staff-web artifact. The customer storefront in webMenu and FastAPI backend deploy separately. Release the compatible backend before using payment features.

## Android

Add an EXPO_TOKEN secret to GitHub Actions for an account with access to @jyothiss/menuApp. Increment expo.android.versionCode and set expo.version before each release. In GitHub Actions select **Lavino staff app → Run workflow → main → apk**. Download the lavino-staff-apk artifact from the completed run. The existing EAS staff-apk profile uses internal distribution. This does not publish to app stores.
