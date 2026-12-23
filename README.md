# MOMS cloud tests

A web page, hosted on Cloudflare, that tests MOMS 2.0 as one user:

1. Open the page, choose the site and click the button.
2. Sign in with the account you want to test (Microsoft password and MFA code).
3. The app reads which role Microsoft gave that account and runs that role's steps from the client test checklist, plus every page in "Who can open what".
4. The report shows on the page. You can download it.

| Site | Sign-in | What runs |
|---|---|---|
| **TEST** | Microsoft, with MFA | Only the steps that look: the menu, which pages open or are refused, and a few page checks. It has copies of real records, so steps that save or need made-up records are listed as "Not run" |
| **DEV** | None: you choose the role | Every step, including saving. Made-up data only |

## Put it on Cloudflare

You need the **Workers Paid** plan ($5 a month when this was written). The Free plan doesn't allow enough computing time.

1. Push this folder to a **private** GitHub repo.
2. In the Cloudflare dashboard: **Workers & Pages** > **Create** > import the repo from GitHub. Keep the name `moms-cloud-tests`, because it must match `wrangler.jsonc`. Leave the build command empty and the deploy command as `npx wrangler deploy`.
3. When it has deployed, open the Worker's **Settings** > **Variables and Secrets** and add a **Secret** named `APP_PASSCODE`: a long passcode for your team, at least 12 characters. Until it's there, the app stays locked.
4. Open the Worker's address and enter the passcode.

Every push to GitHub deploys the new version. For stronger protection than a shared passcode, put the address behind Cloudflare Access.

## Passwords and patient data

- You type your password and MFA code on Microsoft's own page, in a live window onto a browser that Cloudflare runs for this test. This app's code never asks for, reads or saves them. From the finished sign-in it reads only the role names and which test account it is.
- The sign-in window's link works for one minute if it isn't opened, and only while the app is waiting for a sign-in. Anyone with the link could use that window, so don't share it.
- The browser is closed at the end of every run, and the sign-in goes with it. Runs are never recorded.
- **TEST has copies of real records.** They're shown inside a browser on Cloudflare during the run. Check that your organization allows this before using TEST from here. The app takes no pictures there, writes only its own words in the report, and blocks every request that isn't clearly a read. If that block isn't confirmed on before a step, the run stops.
- Reports are kept for 30 days, then deleted.

## Change something

| To change | Edit |
|---|---|
| The sites | `src/site.ts` |
| The checklist steps | `src/checklist.ts` |
| Who should be able to open what | `src/role-access.json` |
| The page and the report | `public/` |

If TEST is ever given made-up data only, set `realRecords` to `false` for it in `src/site.ts` and every step runs there too.

## Try it on your own computer

With Node.js installed: `npm ci`, copy `.dev.vars.example` to `.dev.vars`, then `npm run dev`. DEV works fully. TEST gets as far as the sign-in, because the live window only exists on Cloudflare.
