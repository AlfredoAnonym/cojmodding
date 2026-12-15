# Map category navigation update

The map browser now uses a clear hierarchy instead of mixing every game mode into one flat list:

- **All Maps** is the complete directory.
- **Multiplayer** is the parent for Wild West Legends, Manhunt, Wanted, Shootout, Posse, Custom Gamemodes and Official DLC Maps (when configured).
- **Singleplayer** is a separate top-level filter.
- **COJ 1 Categories** is its own section, with Multiplayer and Singleplayer children; COJ 1 multiplayer modes are nested under Multiplayer.
- Other administrator-created top-level categories remain under an “Other categories” label.

Counts are computed from distinct published map rows. Parent categories include all descendant tags without adding overlapping child counts together. A map tagged both at a parent and child level is counted once in that parent.

Existing database records and category assignments are preserved. No SQL migration is required for this frontend-only navigation/counting correction.

Existing map submission/edit support for selecting multiple game modes, multiple custom category tags, existing account co-authors and external co-author names remains in place. Map cards already display comment counts and link to the comment section.
