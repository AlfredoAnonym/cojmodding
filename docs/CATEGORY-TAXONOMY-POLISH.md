# Category navigation and Top Rated Maps

This release makes the category flyout consistent: Multiplayer opens a compact menu; Custom Gamemodes is a nested vertical list with a fixed right-hand count column, matching the COJ 1 nested list. Counts are shown in fixed-width chips so names and counts do not wrap independently.

The home page now shows the three highest-rated published maps with their average star rating and vote count. Maps without ratings are not ranked.

## Exclusive category visibility

Run `sql/patches/2026-exclusive-map-categories.sql` once. The map form then offers **List this map only in the selected categories and game modes**. Existing maps default to `false` and are not changed. When enabled, a map remains visible in All Maps and in explicitly selected category/game-mode filters, but is omitted from the generic Multiplayer or Singleplayer lists.

The setting is available on both new map submissions and map edits. It is stored in `maps.exclusive_category`. The browser still counts a map once per category, even if a map is selected at both a parent and child level.
