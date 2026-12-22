# Agent Horizon

An unofficial fork based on the [T3 Code](https://github.com/pingdotgg/t3code) source code (v0.1.16). It is not affiliated with, endorsed by, or maintained by T3 Tools, Inc. For the official app, go to [t3.codes](https://t3.codes).

It changes the web frontend only, and runs inside the official desktop app as a [custom frontend](./docs/user/custom-frontends.md).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./.github/readme/horizon-dark.webp" />
  <img src="./.github/readme/horizon-light.webp" width="100%" alt="The new-thread screen: pixel bots for each role in the sidebar, and a dithered planet where the role that needs an answer shines above the horizon" />
</picture>

## What it adds

- **Profiles.** Pills at the bottom of the sidebar narrow it to a set of projects, or to threads whose title names a product. <kbd>⌘←</kbd> and <kbd>⌘→</kbd> move between them.
- **Thread kinds.** The first character of a title gives the thread its own look: `◆ product · role` for a role you talk to, `⟳` for a recurring loop, `↳` for a worker.
- **Role bots.** Role threads open the sidebar as pixel bots. The colour is the product, the hat is the role, and the eyes are the state. Pin a role to turn its row into a face.
- **Horizon.** The new-thread screen shows a dithered planet with one sun per role. A sun rises when its role needs you, and switching profile turns the planet.

### One side of the planet per profile

<img src="./.github/readme/profile-dark.webp" width="100%" alt="The Infra profile: the sidebar keeps its two roles, and the planet has turned to a green side where one role works and another failed" />

### Every bot, in every state

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./.github/readme/bots-dark.webp" />
  <img src="./.github/readme/bots-light.webp" width="100%" alt="Nine role bots, from CTO to Lead, each drawn quiet, waiting on background work, working, done, failed and needing you" />
</picture>

A role with another name gets one of eight more looks, always the same one. The screenshots use made-up projects.

The code is in [`apps/web/src/profiles`](./apps/web/src/profiles).

## Run it

You need the official desktop app in version 0.1.16 and [Vite+](./docs/operations/00_development.md).

```sh
vp i
.profiles/desktop-build.sh
```

Then choose **View → Use Custom Frontend…** in the desktop app and select `.profiles/desktop-dist`. A custom frontend runs with your desktop permissions, so read the code before you trust it.

To start with your own profiles instead of none, put them in `.profiles/seed.local.json` before building:

```json
[
  {
    "id": "acme",
    "name": "Acme",
    "color": "amber",
    "projects": ["acme-web"],
    "titles": ["acme"]
  }
]
```

## License

The source code is under the [MIT License](./LICENSE), copyright T3 Tools Inc. The T3 names, logos and icons still present in the source belong to T3 Tools, Inc. and are not covered by that license; see [TRADEMARK.md](./TRADEMARK.md).
