# JavaMail

[![Mailbox integration](https://github.com/0xSHSH/JavaMail/actions/workflows/web.yml/badge.svg)](https://github.com/0xSHSH/JavaMail/actions/workflows/web.yml)

JavaMail is a multi-user inbox for people on the same installation. Register two accounts in separate browser profiles, send a message from one and select **Refresh** in the other. Each user has independent folders, drafts and read status. You can search, reply, forward and use Cc and Bcc.

Addresses are unverified usernames. Use a unique password and confirm identities separately before sharing private information. There is no external SMTP delivery, email verification, password recovery or attachment support.

## Deploy on Vercel

1. Create a PostgreSQL database and run [sql/postgres.sql](sql/postgres.sql) once in its SQL editor. For Neon, copy the pooled connection string from **Connect**.
2. In [Vercel New Project](https://vercel.com/new), import the existing GitHub repository. Use the repository root, framework **Other**, Node.js 22 and the defaults in [vercel.json](vercel.json). The frontend lives in `public/` and the Node function in `api/mail.js`.
3. Add `DATABASE_URL` as a sensitive **Production** environment variable. Keep it out of source control and client code. Use a separate test database for previews.
4. Deploy from `main`. After any environment change, redeploy. Open the production URL listed under **Domains** and try the two-account check above.

A Vercel `DEPLOYMENT_NOT_FOUND` error means the URL has no accessible deployment. Check the project and domain assignment. If the sign-in screen loads but the API reports a database problem, check the environment scope, connection string and schema.

## Local development

Install Node.js 22 and PostgreSQL 17. Export `DATABASE_URL` for a fresh development database in your shell, then run

```sh
npm ci
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f sql/postgres.sql
npm start
```

Open http://127.0.0.1:3000/. If you keep the connection string in a local ignored `.env` file, start with `node --env-file=.env server.js` after initializing the schema.

## Tests

Use a disposable database with the schema installed. Tests create accounts and messages. Run `npm test` for API integration tests. With the local server running, install Python Playwright and Chromium and run `python tests/browser.py` for the two-session test. [GitHub Actions](.github/workflows/web.yml) runs both against a fresh PostgreSQL service.

## Original Java version

The [Tomcat setup guide](JAVA.md) covers the original Java Servlets, JSP and MySQL application. It runs separately. The Vercel version starts with an empty PostgreSQL database and does not import old accounts or mail.


---

If you found this repository useful, you can support [Shanmukh Sharma’s open-source work](https://buymeacoffee.com/shanmukhsharma).

[![Buy me a coffee](https://img.shields.io/badge/Buy_me_a_coffee-FFDD00?style=flat-square&logo=buymeacoffee&logoColor=000000)](https://buymeacoffee.com/shanmukhsharma)
