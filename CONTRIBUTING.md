# Contributing

Thanks for helping with NullReport. Bug reports, fixes, docs improvements, and new features are
all welcome.

## Issues

Open an issue at https://github.com/izzysec/nullreport/issues. For a bug, include what you did,
what you expected, what happened, your NullReport version (shown in the app), and how you run it
(installer, `docker compose up --build`, or the dev servers). Leave out real client data.

For a security problem, please don't open a public issue. Use
[GitHub's private vulnerability reporting](https://github.com/izzysec/nullreport/security/advisories/new)
instead.

## Pull requests

1. Fork the repo and create a branch from `main`.
2. Make your change, with tests where it makes sense.
3. Run the tests for every subproject you touched (below).
4. Open a pull request that says what changed and why. CI runs the same checks.

Keep pull requests focused: one fix or feature per PR is easier to review.

## Running the tests

Use Node.js 22. Install the templater's dependencies first, because the backend loads it from
`../nullreport-templater`.

```bash
# Templater (node --test)
cd nullreport-templater
npm ci
npm test

# Backend (Vitest; needs the templater deps above)
cd nullreport-backend
npm ci
npx prisma generate
npm test

# Frontend (Vitest, ESLint, production build)
cd nullreport-frontend
npm ci
npm test
npm run lint
npm run build
```

If you change `install.sh` or `update.sh`, keep them POSIX `sh` (they are piped into `sh`) and
check them with:

```bash
sh -n install.sh && sh -n update.sh
shellcheck -s sh install.sh update.sh
```

To run the whole app locally, see [Run from source](README.md#run-from-source).

## License

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
