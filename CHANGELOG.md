# Changelog

All notable changes to pinthread. Versions follow semver; the library is pre-1.0, so minor versions may change APIs.

## 0.2.6

- Docs: new README (banner, GIF, quick starts, API reference, theming, storage, browser support), CONTRIBUTING, SECURITY, issue and PR templates. Package metadata (repository, homepage, bugs, keywords). No runtime change.

## 0.2.5

- Fix: works inside modal overlays (Radix Dialog / Sheet, vaul, MUI Drawer): pointer, focus, wheel and Escape are isolated from the host modal, pointer events and `aria-hidden` / `inert` are restored, pin positions are root-relative, slide-in animations are followed. Pins of a closed drawer are hidden and listed as Detached.

## 0.2.4

- Thread popover redesign: two-row header, ticket chip, icon actions, overflow menu, inline composer. Comment-mode hover label fix.

## 0.2.3

- Default minimised control, comment-mode hover highlight, `externalLinks` in the popover header.

## 0.2.2

- Keep the thread popover inside the viewport.

## 0.2.0

- Context capture with a PII scrubber, optional AI-loop statuses, agent API and webhooks, `pinthread-mcp`, floating control with chords, optimistic updates, light and dark themes.

## 0.1.0

- First release: element-anchored comment pins, threads, resolve, storage and identity adapters, REST adapter, reference server.
