# Security tooling

What runs on this repository. The GitHub settings and app installs a maintainer turns on by hand are in [issue 159](https://github.com/kanushka/sathiya-lk/issues/159).

## What runs

| Tool | Where | When | Blocks merge? |
| --- | --- | --- | --- |
| CodeRabbit | GitHub App, config in `.coderabbit.yaml` | every non-draft PR | no (comments only) |
| Trivy (`trivy.yml`) | filesystem scan: `pnpm-lock.yaml` vulnerabilities, secrets, IaC misconfig | PRs, pushes to `main`, Mondays, deploys | report-only on PRs and pushes (results in **Security → Code scanning**); blocking in the staging and production deploy workflows: CRITICAL/HIGH vulnerabilities with a fix, any CRITICAL/HIGH secret or misconfiguration |
| CodeQL (`codeql.yml`) | JavaScript/TypeScript and GitHub Actions, `security-extended` queries | PRs, pushes to `main`, Tuesdays, deploys | only if made a required check; blocking in the deploy workflows (open high/critical alerts) |
| OpenSSF Scorecard (`scorecard.yml`) | repo supply-chain posture, badge in the README | pushes to `main`, Wednesdays, branch protection changes | no |
| Dependabot (`.github/dependabot.yml`) | npm (pnpm workspace) and GitHub Actions | weekly, Mondays (Asia/Colombo), 7-day cooldown | n/a (opens PRs) |
| GitHub secret scanning + push protection | GitHub-side | every push | push protection blocks pushes with known secrets |

Trivy also scans for secrets as a second layer. There is no gitleaks job: GitHub secret scanning is free for public repos, scans the whole history, and push protection stops a leak before it lands, which gitleaks in CI can't.

Trivy and CodeQL stay report-only on PRs and pushes. The deploy workflows call both with `blocking: true`: Trivy adds a second scan (`severity: CRITICAL,HIGH`, `ignore-unfixed: true`, `exit-code: '1'`) after the SARIF upload, and CodeQL adds a `gate` job that fails while `main` (or the deployed ref) has open high or critical CodeQL alerts. `ignore-unfixed` only applies to vulnerabilities, so a CRITICAL/HIGH secret or misconfiguration blocks even without a fix. To unblock: fix the finding; or, for an accepted Trivy finding, add it to `.trivyignore.yaml` (both Trivy scans read it via `TRIVY_IGNOREFILE`) under `vulnerabilities`, `secrets` or `misconfigurations` with its `id`, a `paths` list naming only the reviewed file(s), and a `statement` saying why. Without `paths` the ID is ignored in every file, so a later finding with the same ID elsewhere would pass unseen. Dismissing the Trivy alert in GitHub is not enough, because the deploy runs its own scan. For CodeQL, fix the code or dismiss the alert in **Security → Code scanning** with a reason; the gate reads open alerts, so a dismissal unblocks it.

Trivy has no checks for `firebase.json`, `*.rules` or GitHub workflows; the CodeQL `actions` language and the CodeRabbit path instructions cover the workflows, and `tests/rules` covers the security rules.

All workflow actions are pinned by commit SHA with a version comment. Dependabot bumps the SHA and the comment together.

Dependabot ignores `@types/node` majors because CI runs Node 22 (`.nvmrc`). pnpm itself is pinned to 9 in the workflows, not by Dependabot.
