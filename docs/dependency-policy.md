# Dependency policy

Verified on 17 November 2026.

## Versions

The project uses React Router 8 in framework mode, including server loaders,
actions, rendering, and a Node application server. Direct dependencies use exact
versions. The generated `pnpm-lock.yaml` records the complete dependency graph
and package integrity hashes.

Production starts the standard `@react-router/serve` command with `server.mjs`.
That small entry re-exports the build and sets the public action host from
`APP_URL` at runtime. It adds no dependency or custom HTTP server; see
[architecture](architecture.md).

| Package or runtime          | Version    |
| --------------------------- | ---------- |
| Node.js used for validation | 24.22.1    |
| Node.js supported range     | `^24.15.0` |
| pnpm                        | 11.25.0    |
| `react-router`              | 8.5.1      |
| `@react-router/dev`         | 8.5.1      |
| `@react-router/node`        | 8.5.1      |
| `@react-router/serve`       | 8.5.1      |
| `react`                     | 19.3.1     |
| `react-dom`                 | 19.3.1     |
| `isbot`                     | 5.2.3      |
| `vite`                      | 8.3.7      |
| `typescript`                | 6.0.3      |
| `@types/node`               | 24.19.2    |
| `@types/react`              | 19.3.0     |
| `@types/react-dom`          | 19.3.0     |

React Router 8.5.1 was released on 27 October 2026. React Router 8 requires at
least Node 22.22, React 19.2.7, and Vite 7; this project's stricter Node 24 range
also covers its built-in SQLite implementation. Node's `node:sqlite` API has
release-candidate status in the validated runtime. No separate SQLite driver or
ORM is installed.

Vite 8.3.7 was published on 9 November and meets the age requirement. Vite 8.3.8,
published on 11 November, was still too young on the verification date, so it
was deliberately not selected. Dates were checked against the npm registry's
publication metadata.

## Supply-chain policy

`pnpm-workspace.yaml` sets:

| Setting | Value | Effect |
| --- | --- | --- |
| `minimumReleaseAge` | `10080` | Versions must be at least 7 days old (`7 × 24 × 60` minutes), for direct and transitive dependencies. |
| `minimumReleaseAgeStrict` | `true` | Fail instead of falling back when no sufficiently old version matches. |
| `minimumReleaseAgeIgnoreMissingTime` | `false` | Reject packages whose publication time is missing. |
| `trustPolicy` | `no-downgrade` | Reject a version published with weaker trust (provenance, trusted publisher) than earlier releases — the typical sign of a hijacked maintainer token. |
| `blockExoticSubdeps` | `true` | Transitive dependencies may only come from the registry, not git repositories or tarball URLs. |
| `allowBuilds` | `{}` | No dependency lifecycle scripts (`postinstall` etc.) run. |
| `strictDepBuilds` | `true` | Install fails if a dependency wants a build script that is not allowed. |
| `saveExact`, `engineStrict`, `strictPeerDependencies` | `true` | Exact versions, enforced Node/pnpm versions, strict peer resolution. |

No package is excluded from these policies. The tested dependency graph
installs and builds without granting any build scripts, and pnpm reports
"Lockfile passes supply-chain policies" on install. The application scripts in
`package.json`, such as `pnpm build`, remain available.

The package manager is pinned in `package.json`, and `engineStrict` checks the
declared Node and pnpm versions. Use the same package manager throughout the
project; do not generate npm or Yarn lockfiles.

## Reproducible installation

After installing the declared Node and pnpm versions, run this from the project
directory:

```sh
pnpm install --frozen-lockfile
pnpm check
```

Use the frozen command in CI and deployments. It fails if the manifest and
lockfile disagree. Commit `package.json`, `pnpm-workspace.yaml`, and
`pnpm-lock.yaml` together when changing dependencies. Do not commit
`node_modules` or generated build files.

## Updating a dependency

Choose and review a compatible version that is at least seven days old. Update
the exact version through pnpm, then run the checks:

```sh
pnpm add --save-exact package-name@reviewed-version
pnpm check
pnpm install --frozen-lockfile
```

Use `--save-dev` as well for a development dependency. Review both the manifest
and lockfile changes, including transitive changes. React Router's companion
packages should stay on the same release. React and React DOM should also stay
on matching releases.

If resolution fails because a release is too young, keep the existing working
version or choose another compatible version that satisfies the policy. If a
registry omits publication dates, use a registry that provides them. Keep the
configured checks enabled.

The age delay is one supply-chain precaution. It does not prove that an older
package is free of defects; code review, the lockfile, and the application's
checks remain necessary.

## Primary references

- [React Router release notes](https://reactrouter.com/changelog)
- [React Router v8 requirements and migration notes](https://reactrouter.com/upgrading/v7)
- [pnpm dependency resolution settings](https://pnpm.io/settings/dependency-resolution)
- [pnpm supply-chain guidance](https://pnpm.io/supply-chain-security)
- [pnpm 11 configuration and lifecycle-script changes](https://pnpm.io/blog/releases/11.0)
- [pnpm install and frozen lockfiles](https://pnpm.io/cli/install)
- [Vite publication metadata](https://registry.npmjs.org/vite)
- [Node 24.22.1 SQLite documentation](https://nodejs.org/download/release/v24.22.1/docs/api/sqlite.html)
