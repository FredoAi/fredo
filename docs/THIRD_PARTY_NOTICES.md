# Third-Party Notices

This file records the third-party components that Fredo **bundles** or **depends on**, together
with their licenses and required attributions.

Fredo itself is dual-licensed under the MIT and Apache-2.0 licenses. The SPDX expression for
Fredo's own license is `MIT OR Apache-2.0` (as recorded in the root `package.json`); the license
texts are the repository-root [`LICENSE`](../LICENSE), [`LICENSE-MIT`](../LICENSE-MIT), and
[`LICENSE-APACHE-2.0`](../LICENSE-APACHE-2.0).

> **Scope.** Fredo ships three classes of third-party component with a distribution obligation:
>
> 1. **The companion inference runtime** — `llama.cpp` (built through the `llama-cpp-4` /
>    `llama-cpp-sys-4` Rust bindings and shipped as native runtime DLLs **beside `fredo.exe` in the
>    install directory**, the `engine-payload/` resource tree) plus the native GPU runtime
>    redistributable that build links against (Vulkan). See §1 and §2.
> 2. **Doom Mode** — the game data (`DOOM1.WAD`) and the engine (`neurodoom`). See §3 and §4.
> 3. Nothing else is bundled with a source-distribution obligation.
> 4. **Design references** (section 7) are *attribution only*: visual references
>    used while designing the companion avatar's Doom mode. No geometry,
>    texture, or material from them is bundled or redistributed.
>
> Since Spec #3141 the companion runtime is **in-process** (no `llama-server` executable is shipped
> and no separate inference program is distributed); since Spec #3158 the `llama.cpp`/ggml build
> ships as the `engine-payload/` DLL set beside `fredo.exe`, so the engine is loaded in-process
> rather than linked into the executable.

---

## 1. Companion inference runtime — `llama.cpp` (via `llama-cpp-4` / `llama-cpp-sys-4`)

| Field | Value |
|-------|-------|
| Component | `llama.cpp` (upstream engine) |
| Linked through | `llama-cpp-4` 0.11.0 + `llama-cpp-sys-4` 0.11.0 (Rust bindings; pinned in `apps/tauri/src-tauri/Cargo.toml` / `Cargo.lock`) |
| Pinned upstream revision | `785322d17f` (`b12032+1`), from `https://github.com/ggml-org/llama.cpp` |
| License | **MIT OR Apache-2.0** (`llama-cpp-4`/`llama-cpp-sys-4` are dual-licensed; upstream `llama.cpp` is MIT) |
| Upstream | https://github.com/ggml-org/llama.cpp |
| Bindings upstream | https://github.com/eugenehp/llama-cpp-rs |
| Distribution form | **Shipped as native runtime DLLs** beside `fredo.exe` in the install directory (the `engine-payload/` bundle resource tree) — no `llama-server` executable, no separate inference program, no runtime download of the engine. **No TLS stack is shipped or required**: the engine is built with `LLAMA_OPENSSL=OFF` and every payload DLL is import-scanned (load-time and delay-load) to forbid a `libssl*`/`libcrypto*` import, so no OpenSSL library is distributed with Fredo and no OpenSSL licence obligation arises |
| Use in Fredo | The companion's in-process inference engine (`applications/llm_server/engine/`): model loading, chat templating, sampling, MTP speculative decoding, and multimodal (`mtmd`) vision/audio encoding. |

**Why it is recorded here.** `llama.cpp` is the engine that actually runs the companion model. It is
built from the crate's pinned upstream revision and shipped as the compiled `engine-payload/` DLLs
beside `fredo.exe`, so Fredo distributes a compiled copy of it. Both the MIT and Apache-2.0 licenses
permit this provided the copyright and license notices are retained — the upstream `LICENSE` (MIT)
and the crate's chosen dual license cover the shipped artifact.

---

## 2. Native GPU runtime redistributables (Vulkan)

The release build enables the `vulkan` backend (with CPU always available) so ggml can select a
device at runtime. The backend links against a vendor redistributable that the installer therefore
ships or depends on:

| Component | Role | License / terms | Upstream | Distribution form |
|-----------|------|-----------------|----------|-------------------|
| **Vulkan** (loader + headers; the GPU driver's Vulkan ICD is supplied by the machine's graphics driver) | The GPU backend for the `vulkan` build feature | **Apache-2.0** (Vulkan-Headers / Vulkan-Loader, Khronos Group) | https://www.vulkan.org/ · https://github.com/KhronosGroup/Vulkan-Loader | Loader and headers linked by the shipped `engine-payload/` DLL set beside `fredo.exe`; the Vulkan ICD (driver) is supplied by the machine's graphics driver and is **not** bundled |
| **ggml** (in-tree in `llama.cpp`) | The tensor/graph backend both the GPU path and the CPU path run on | **MIT** (same upstream `llama.cpp` repository) | https://github.com/ggml-org/ggml | Built in-tree from `llama.cpp` and shipped as part of the `engine-payload/` DLL set beside `fredo.exe` — never downloaded at runtime |

**Notes.**
- The Vulkan ICD (driver) is **not** bundled — it comes from the user's installed graphics driver;
  Fredo bundles only the loader/headers it links, under Apache-2.0.
- **There is no CUDA redistributable.** The `cuda` backend is not compiled: Vulkan covers NVIDIA,
  AMD and Intel from a single code path, and the CUDA build (71 `.cu` translation units through
  `nvcc`/`cicc`/`ptxas`) dominated the native build cost for a 10-30% inference gain on one vendor.
  Re-introducing it would mean re-adding the `cuda` feature, the `CUDA_PATH` import-library wiring
  in `apps/tauri/src-tauri/build.rs`, the toolkit step in both workflows, and the NVIDIA EULA entry
  in the table above.
- If a release build enables only the CPU backend, no GPU redistributable is included; the entry
  above applies to the shipped Vulkan build described in `docs/ARCHITECTURE.md`.

---

## 3. Doom Mode engine — `neurodoom` 0.6.7

| Field | Value |
|-------|-------|
| Component | `neurodoom` |
| Version | **0.6.7** (pinned in `apps/tauri/src-tauri/Cargo.toml`; resolved in `Cargo.lock`) |
| License | **BSD-3-Clause** |
| Upstream | https://codeberg.org/olanod/NeuroDoom |
| Package page | https://crates.io/crates/neurodoom/0.6.7 |
| Author / publisher | Daniel Olano (`olanod`) |
| Distribution form | Cargo dependency — **not vendored**, **not shipped as source**, **not prebuilt** |
| Use in Fredo | Doom Mode's native, in-process, deterministic, headless Doom engine adapter (`apps/tauri/src-tauri/src/applications/doom/engine.rs`) embedded with the bundled `DOOM1.WAD`. |

**Why it was chosen (license).** `neurodoom` is pure Rust (`#![no_std]` + `alloc`, `std` feature on
by default) and permissively licensed under **BSD-3-Clause**, so it carries **no GPL obligation and
no corresponding-source obligation**. It replaces the previous GPL-2.0 RESTful-DOOM engine (see
§5). Because it is a **cargo dependency** (not vendored source), Fredo distributes no engine source
and builds no engine at runtime.

### BSD 3-Clause License

Copyright (c) 2025, NeuroDoom contributors

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice,
   this list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.

3. Neither the name of the copyright holder nor the names of its
   contributors may be used to endorse or promote products derived from
   this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE
ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE
LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR
CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF
SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS
INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN
CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE)
ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE
POSSIBILITY OF SUCH DAMAGE.

---

## 4. Doom Mode game data — `DOOM1.WAD` (id Software shareware)

| Field | Value |
|-------|-------|
| File | `apps/tauri/src-tauri/doom/DOOM1.WAD` (bundled, **tracked** in git) |
| Size | 4,196,020 bytes |
| Content | id Software DOOM, **shareware** release — Episode 1, "Knee-Deep in the Dead" (`E1M1`–`E1M9`) |
| Provenance | id Software's shareware distribution of DOOM v1.9 (distribution archive `doom19s.zip`), released for free redistribution |
| Modification | **Unmodified** — the upstream shareware IWAD, byte-for-byte |
| License | **id Software shareware** — the shareware episode is redistributable free of charge in its original, unmodified form (see *Redistribution note*); no OSI open-source license applies |
| Upstream | https://www.doomworld.com/idgames/?id=7043 |
| Distribution form | Bundled unmodified shareware IWAD, embedded into the binary at build time (`include_bytes!`) and shipped in the app bundle — never downloaded at runtime |
| Use in Fredo | The native engine's IWAD input; embedded into the binary at build time (`include_bytes!`) and embedded in the app bundle. |

**Redistribution note.** The DOOM shareware release is the first episode of DOOM, which id Software
released expressly for free redistribution. id Software's shareware distribution terms permit
redistributing the shareware episode **in its original, unmodified form** free of charge (no fee
beyond a reasonable cost of duplication/distribution). Fredo therefore bundles the unmodified
shareware `DOOM1.WAD` as Doom Mode's game data — **not** the retail/commercial `DOOM.WAD`, which is
proprietary and is never downloaded, bundled, or redistributed.

References:

- id Software shareware distribution — `doom19s.zip` / `doom19s.txt` on
  `ftp://ftp.idsoftware.com/idstuff/doom/`, mirrored in the idgames archive
  (https://www.doomworld.com/idgames/?id=7043).
- Doom Wiki — *Shareware* (the first nine-level episode, shared for free redistribution):
  https://doom.fandom.com/wiki/Shareware

**Trademarks.** DOOM and the DOOM logo are trademarks of id Software LLC / ZeniMax Media Inc. Fredo
is **not affiliated with, endorsed by, or sponsored by** id Software; the DOOM name is used only to
identify the bundled shareware game data.

---

## 5. Removed GPL corresponding-source obligation (RESTful-DOOM)

The previous Doom Mode engine was **RESTful-DOOM**, a fork of Chocolate Doom distributed under the
**GNU GPL, version 2**. Fredo discharged that obligation by vendoring the exact pinned GPL-2.0
**corresponding source** in-repo and shipping it as a Tauri bundle resource (Spec #3012;
`doom/source` / `doom/scripts`).

Spec #3023 replaced that engine with the BSD-3-Clause `neurodoom` adapter. The GPL
corresponding-source obligation therefore **no longer applies**, and Spec #3023 (ST-6) has removed
the resources it required:

- `vendor/restful-doom/**` — the vendored GPL-2.0 corresponding source. **Removed.**
- `scripts/doom/**` — the from-source build scripts and patches. **Removed.**
- `apps/tauri/src-tauri/tauri.conf.json` → the `bundle.resources` entries
  (`"../../../vendor/restful-doom/": "doom/source/"` and `"../../../scripts/doom/": "doom/scripts/"`)
  — the GPL corresponding-source bundle resources. **Removed.**
- `docs/doom-mode-acquisition.md` — the superseded GPL/provisioning decision record. **Removed.**

The Doom Mode side ships **no engine source, no engine binary, and no toolchain**; its only artifact
with a distribution obligation is the shareware `DOOM1.WAD` recorded in §4.

---

## 6. Removed out-of-process companion runtime (open question)

Spec #3141 replaced the previously-bundled **`llama-server` executable** with the in-process
`llama-cpp-4` runtime documented in §1. No separate inference binary is built, bundled, or
distributed any more, so the previous notices entry for a bundled server executable no longer
applies. The `llama.cpp` engine itself is still distributed — now as the `engine-payload/` DLLs
beside `fredo.exe` (§1) — and the GPU runtime redistributables it links are recorded in §2.

---

## 7. Design references (attribution only - not bundled)

The companion avatar's secret **Doom mode** armour was designed by studying a
third-party base model. **No geometry from it is shipped**: no vertices, meshes,
textures, materials or bone data from the reference appear in
`fredo-character.glb` or anywhere else in the distribution. It is credited here
because the design derives from it and its licence requires attribution.

### 7.1 Posable Doomguy (Blender file) - Fjaru

| Field | Value |
|-------|-------|
| Work | "Posable Doomguy (Blender file)" |
| Author | Fjaru |
| Source | https://www.thingiverse.com/thing:4873090 |
| Licence | **Creative Commons Attribution 4.0** (CC BY 4.0) |
| Licence URL | https://creativecommons.org/licenses/by/4.0/ |
| Used for | Proportion study and part decomposition for the doom-mode armour kit - helmet / visor / respirator, torso, shoulder pads, belt, knee pads and boots |
| Redistributed | **No**. Reference only. The reference files (`.blend`, STL, textures) are not committed to this repository, not bundled with the app, and not redistributed in any form |
| Distribution form | **Reference only — no geometry shipped** — the reference files (`.blend`, STL, textures) are not committed to this repository, are not bundled with the app, and are not redistributed in any form |

**Why attribution is still owed.** CC BY 4.0 requires credit for the original
even when only the *derived design* is published, and the acknowledgement costs
nothing. The credit is reproduced in the avatar documentation
(`.opencode/wireframes/blender/ASSET.md`) so designers working on the avatar see
it next to the thing it refers to.

**Trademarks.** The doom-mode avatar is an homage to the DOOM Slayer character.
DOOM and the DOOM logo are trademarks of id Software LLC / ZeniMax Media Inc.
Fredo is **not affiliated with, endorsed by, or sponsored by** id Software. The
in-app avatar is an original reconstruction built from voxel slabs and primitive
plates - it is not a copy of, and contains no assets from, any id Software title.

---

*Authored by Developer - Spec #3023 (ST-8); amended by Spec #3141 (ST-6);
design-reference attribution added for the companion avatar's Doom mode.*

---

## 8. tscircuit.com editor application

| Field | Value |
|-------|-------|
| Component | **tscircuit.com editor application** — third-party Fredo app package `third-party-apps/tscircuit-editor/` |
| Upstream | https://github.com/tscircuit/tscircuit.com |
| Pinned upstream revision | `95769bbb4c13abfa9eab68f0b088ca11d571aa67` |
| License | **MIT** |
| Copyright / attribution | Copyright (c) 2024 tscircuit Inc. — distributed under the MIT License below |
| Build inputs | `scripts/tscircuit-app/build-tscircuit-app.mjs` (build script) and `scripts/tscircuit-app/upstream.patch` (patch set) against the pinned revision |
| Distribution form | The upstream application is built from the pinned revision and shipped as package content under `third-party-apps/tscircuit-editor/editor/**` (entry `editor/main.js`); provenance is recorded in `third-party-apps/tscircuit-editor/provenance.json` and the package notices in `third-party-apps/tscircuit-editor/NOTICE` |
| Use in Fredo | The self-hosted tscircuit editor application opened as a third-party Fredo app (the editor bundle ships as package content) |

**Why it is recorded here.** The app package redistributes the compiled
tscircuit.com editor application built from the MIT-licensed upstream repository at
the pinned revision, together with its bundled third-party dependencies. The MIT
license permits this provided the copyright and license notices are retained — the
upstream `LICENSE` is reproduced below, followed by the bundled-dependency notices.

### MIT License

MIT License

Copyright (c) 2024 tscircuit Inc.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

### Bundled third-party dependencies

The built editor bundle under `third-party-apps/tscircuit-editor/editor/**` bundles the
94 third-party packages listed below. Each entry names the package, the
installed version, its license, and its copyright or attribution; every package listed
is an installed dependency of the pinned upstream build whose code renders into the
bundled output. The same list is recorded in the package's `NOTICE`.

- `@codemirror/autocomplete@6.20.4` — MIT — Copyright (C) 2018-2021 by Marijn Haverbeke <marijn@haverbeke.berlin> and others
- `@codemirror/lang-javascript@6.2.5` — MIT — Copyright (C) 2018-2021 by Marijn Haverbeke <marijn@haverbeke.berlin> and others
- `@codemirror/lang-json@6.0.2` — MIT — Copyright (C) 2018-2021 by Marijn Haverbeke <marijn@haverbeke.berlin> and others
- `@codemirror/lint@6.9.8` — MIT — Copyright (C) 2018-2021 by Marijn Haverbeke <marijn@haverbeke.berlin> and others
- `@codemirror/state@6.7.6` — MIT — Copyright (C) 2018-2021 by Marijn Haverbeke <marijn@haverbeke.berlin> and others
- `@codemirror/view@6.44.3` — MIT — Copyright (C) 2018-2021 by Marijn Haverbeke <marijn@haverbeke.berlin> and others
- `@hookform/resolvers@3.10.0` — MIT — Copyright (c) 2019-present Beier(Bill) Luo
- `@radix-ui/react-accordion@1.3.6` — MIT — Copyright (c) 2022 WorkOS
- `@radix-ui/react-alert-dialog@1.2.6` — MIT — Copyright (c) 2022 WorkOS
- `@radix-ui/react-avatar@1.3.5` — MIT — Copyright (c) 2022 WorkOS
- `@radix-ui/react-checkbox@1.4.6` — MIT — Copyright (c) 2022 WorkOS
- `@radix-ui/react-collapsible@1.2.6` — MIT — Copyright (c) 2022 WorkOS
- `@radix-ui/react-dialog@1.3.6` — MIT — Copyright (c) 2022 WorkOS
- `@radix-ui/react-dropdown-menu@2.3.1` — MIT — Copyright (c) 2022 WorkOS
- `@radix-ui/react-icons@1.3.2` — MIT — Copyright (c) 2022 WorkOS
- `@radix-ui/react-label@2.1.21` — MIT — Copyright (c) 2022 WorkOS
- `@radix-ui/react-popover@1.4.1` — MIT — Copyright (c) 2022 WorkOS
- `@radix-ui/react-scroll-area@1.4.5` — MIT — Copyright (c) 2022 WorkOS
- `@radix-ui/react-select@2.5.1` — MIT — Copyright (c) 2022 WorkOS
- `@radix-ui/react-slot@1.5.4` — MIT — Copyright (c) 2022 WorkOS
- `@radix-ui/react-switch@1.4.6` — MIT — Copyright (c) 2022 WorkOS
- `@radix-ui/react-tabs@1.2.6` — MIT — Copyright (c) 2022 WorkOS
- `@radix-ui/react-tooltip@1.5.1` — MIT — Copyright (c) 2022 WorkOS
- `@resvg/resvg-wasm@2.6.2` — MPL-2.0 — resvg-js (https://github.com/yisibl/resvg-js)
- `@tscircuit/3d-viewer@0.0.654` — MIT — Copyright (c) 2024 tscircuit
- `@tscircuit/assembly-viewer@0.0.5` — MIT — Copyright (c) 2024 tscircuit Inc.
- `@tscircuit/checks@0.0.192` — MIT — Copyright (c) 2024 tscircuit Inc. (LICENSE in the upstream repository; the npm package ships no license file)
- `@tscircuit/circuit-json-util@0.0.137` — MIT — Copyright (c) 2024 tscircuit Inc.
- `@tscircuit/create-snippet-url@0.0.14` — MIT — Copyright (c) 2025 tscircuit
- `@tscircuit/drawing-viewer@0.0.8` — MIT — Copyright (c) 2025 tscircuit Inc.
- `@tscircuit/eval@0.0.1897` — MIT — Copyright (c) 2024 tscircuit Inc.
- `@tscircuit/footprinter@0.0.450` — ISC — Copyright (c) 2024 tscircuit Inc.
- `@tscircuit/internal-dynamic-import@0.0.20` — MIT — Copyright (c) 2026 tscircuit Inc. (LICENSE in the upstream repository; the npm package ships no license file)
- `@tscircuit/math-utils@0.0.36` — MIT — Copyright (c) 2024 tscircuit Inc.
- `@tscircuit/mm@0.0.8` — MIT — Copyright (c) 2025 tscircuit Inc. (LICENSE in the upstream repository; the npm package ships no license file)
- `@tscircuit/monaco-code-editor@0.0.28` — MIT — Copyright (c) 2025 tscircuit Inc.
- `@tscircuit/order-dialog@0.0.1` — attribution: © tscircuit Inc. — no license file is published in the package or its repository at the installed revision
- `@tscircuit/pcb-viewer@1.11.456` — MIT — Copyright (c) 2024 tscircuit
- `@tscircuit/props@0.0.719` — ISC — Copyright (c) 2024 tscircuit Inc.
- `@tscircuit/runframe@0.0.3395` — MIT — Copyright (c) 2024 tscircuit
- `@tscircuit/schematic-viewer@2.0.115` — MIT — Copyright (c) 2024 tscircuit Inc.
- `@tscircuit/simulation-charts-viewer@0.1.4` — MIT — Copyright (c) 2026 tscircuit Inc.
- `@tscircuit/system-block-viewer@0.0.5` — MIT — Copyright (c) 2026 tscircuit contributors
- `@typescript/ata@0.9.8` — MIT (per package.json; the bundled LICENSE file is Creative Commons Attribution 4.0) — Microsoft Corporation
- `@typescript/vfs@1.6.6` — MIT — Copyright (c) Microsoft Corporation
- `@valtown/codemirror-ts@2.3.1` — ISC — Copyright (c) 2023, Val Town
- `circuit-json@0.0.563` — ISC — Copyright (c) 2024 tscircuit Inc.
- `circuit-json-to-altium@0.0.1` — MIT — Copyright (c) 2026 tscircuit Inc.
- `circuit-json-to-bom-csv@0.0.28` — MIT (per the bundled LICENSE file; package.json declares no license field) — Copyright (c) 2024 tscircuit
- `circuit-json-to-gerber@0.0.132` — MIT — Copyright (c) 2024 tscircuit Inc.
- `circuit-json-to-pnp-csv@0.0.23` — MIT (per the bundled LICENSE file; package.json declares no license field) — Copyright (c) 2024 tscircuit
- `circuit-json-to-step@0.0.57` — MIT — Copyright (c) 2025 tscircuit Inc.
- `circuit-to-svg@0.0.477` — ISC — tscircuit Inc. (https://github.com/tscircuit/circuit-to-svg)
- `class-variance-authority@0.7.1` — Apache-2.0
- `clsx@2.1.1` — MIT — Copyright (c) Luke Edwards <luke.edwards05@gmail.com> (lukeed.com)
- `cmdk@1.1.1` — MIT — Copyright (c) 2022 Paco Coursey
- `dsn-converter@0.0.90` — MIT — Copyright (c) 2024 tscircuit Inc.
- `fast-json-stable-stringify@2.1.0` — MIT — Copyright (c) 2017 Evgeny Poberezkin, Copyright (c) 2013 James Halliday
- `fflate@0.8.4` — MIT — Copyright (c) Arjun Barrett
- `file-saver@2.0.5` — MIT — Copyright © 2016 Eli Grey
- `format-si-prefix@0.3.2` — MIT — Copyright (c) 2015 Thom Wright
- `fuse.js@7.5.0` — Apache-2.0
- `javascript-time-ago@2.6.4` — MIT — Copyright (c) 2016 @catamphetamine <purecatamphetamine@gmail.com>
- `jose@5.10.0` — MIT — Copyright (c) 2018 Filip Skokan
- `jszip@3.10.2` — MIT OR GPL-3.0-or-later (used under MIT) — Copyright (c) 2009-2016 Stuart Knightley, David Duponchel, Franz Buchinger, António Afonso
- `ky@1.14.3` — MIT — Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (sindresorhus.com)
- `lucide-react@0.488.0` — ISC — Copyright (c) for portions of Lucide are held by Cole Bemis 2013-2022 as part of Feather (MIT); other copyright (c) Lucide Contributors
- `marked@16.4.2` — MIT — Copyright (c) 2018+, MarkedJS (https://github.com/markedjs/)
- `ms@2.1.3` — MIT — Copyright (c) 2020 Vercel, Inc.
- `papaparse@5.7.2` — MIT — Copyright (c) 2015 Matthew Holt
- `parseunit@0.3.1` — MIT — Copyright (c) 2015 Thom Wright
- `react@19.3.1` — MIT — Copyright (c) Meta Platforms, Inc. and affiliates.
- `react-dom@19.3.1` — MIT — Copyright (c) Meta Platforms, Inc. and affiliates.
- `react-error-boundary@6.1.7` — MIT — Copyright (c) 2020 Brian Vaughn
- `react-helmet@6.1.0` — MIT — Copyright (c) 2015 NFL
- `react-helmet-async@2.0.5` — Apache-2.0
- `react-hook-form@7.94.0` — MIT — Copyright (c) 2019-present Beier(Bill) Luo
- `react-hot-toast@2.6.1` — MIT — Copyright (c) 2020 Timo Lins
- `react-intersection-observer@9.16.0` — MIT — Copyright (c) 2023 React Intersection Observer authors
- `react-markdown@10.1.0` — MIT — Copyright (c) Espen Hovlandsdal
- `react-query@3.39.3` — MIT — Copyright (c) 2019 Tanner Linsley
- `react-resizable-panels@2.1.9` — MIT — Copyright (c) 2023 Brian Vaughn
- `redaxios@0.5.1` — Apache-2.0
- `remark-gfm@4.0.1` — MIT — Copyright (c) Titus Wormer <tituswormer@gmail.com>
- `shiki@3.23.0` — MIT — Copyright (c) 2021 Pine Wu
- `stepts@0.0.1` — MIT — Copyright (c) 2025 tscircuit Inc.
- `tailwind-merge@2.6.2` — MIT — Copyright (c) 2021 Dany Castillo
- `three@0.165.0` — MIT — Copyright © 2010-2024 three.js authors
- `three-stdlib@2.36.1` — MIT — Copyright (c) 2021-2023 Poimandres
- `typescript@5.9.3` — Apache-2.0
- `use-mouse-matrix-transform@1.3.5` — MIT — Copyright (c) 2025 Severin Ibarluzea
- `wouter@3.13.0` — Unlicense — Alexey Taktarov (https://github.com/molefrog/wouter)
- `zod@3.25.76` — MIT — Copyright (c) 2025 Colin McDonnell
- `zustand@4.5.7` — MIT — Copyright (c) 2019 Paul Henschel

Dependencies bundled by these packages (their own transitive dependencies) remain
under their respective licenses and attributions.
