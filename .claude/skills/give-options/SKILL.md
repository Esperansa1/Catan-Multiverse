---
name: give-options
description: Show several different designs to choose from before building one. Use when the user types /give-options, or when a new or reworked visual design (art, icon, piece, screen, component, animation) is proposed and its look is still open. Skip it for small tweaks, bug fixes, and designs the user has already picked or fully specified.
argument-hint: "[count] [what to design]"
---

# Give options

Request: $ARGUMENTS

Read the request as free text: a count, a subject and perhaps a style, in any order ("5 for a ship design"). With no count, make 3. With no subject, use the design being discussed; if there is none, ask what to design.

## 1. Settle the style

Take it from the first source that answers: the request, a reference the user gave, this conversation, the project. For the project, open the closest existing siblings (the art or screens the new design will sit beside) and note their palette, outline, shading, perspective and size.

Done when you can state the style in one line and say where it came from. Put that line above the options, so the user can correct it.

## 2. Draft exactly the number asked for

All options share the style and the technical format. Each is a different **type**: another concept, silhouette, structure or metaphor. For a ship that could be a longship, a round merchant cog, a raft, a twin-hull and a paper boat. If the user asked for different styles, vary the style as well.

List the concepts in one line each before drawing. Replace any that needs a colour or a small detail to tell it apart from another.

Draft each one far enough to judge at its real size. Drafts live in the scratchpad.

## 3. Show them

Look at every option yourself first and fix what is broken. Then show the pictures in the conversation, numbered, each with a short name, what sets it apart and its main drawback. Say which one you would pick and why.

- **Game art:** show it on the real table, as described below.
- **Interface:** a screenshot or rendered mockup of each option, at the same size and with the same content.
- **Something that cannot be drawn** (a sound, a rule, a flow): a short concrete description or a small diagram of each.

## 4. Let the user choose

End the turn with one plain question asking for a number. Ask it in text, because the question dialog holds only 4 options.

The project's files stay as they were until the user answers. Then:

- **A number:** build that one fully, including every variant and place it is used.
- **A mix** ("2 with the sail of 4"): build the mix.
- **None of them:** ask what missed if they did not say, then draft a new round of new types.

## Game art in Catan World

Formats and file names are in `docs/ASSET_REQUEST.md`; siblings are in `assets/` and `assets/exp/`. Draw one player colour per option, and the other colours only after the choice.

The user judges art from in-game pictures of prepared states. For each option:

1. Copy the current asset to the scratchpad, then put the option in its place.
2. Find the scene in `tests/e2e/asset-scenes.ts` that shows the piece, set `E2E_CLIENT_PORT` and `E2E_SERVER_PORT` to free ports (a server already running may belong to another checkout and show the wrong art), and run `npm run test:pictures -- -g "scene: <name>"`. Only that npm script saves pictures.
3. Copy the picture out of `asset-screenshots/` to the scratchpad before the next run overwrites it, and crop it to the piece.

Afterwards put the original asset back, even if a run failed, and check that `git status` matches what it was before you started. If no scene shows the piece, preview the drafts beside their siblings on the board's background colour and say that they are not in-game pictures.
