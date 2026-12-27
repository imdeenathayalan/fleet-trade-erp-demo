# Design System & Motion Specification

## 1. Visual Philosophy
Restrained, high-density enterprise UI inspired by Linear, Shopify Polaris, and Carbon Design System.
- **No** neon colors, bright gradients, glassmorphism, giant decorative cards, pill-everything, or emoji icons.
- Crisp 1px borders, subtle radius (`4px`–`8px`), tabular numerals (`tabular-nums`) for all currency/quantity columns, right-aligned monetary columns.

## 2. Color Tokens
- Main background: `#F6F6F3`
- Surface: `#FFFFFF`
- Primary text: `#202321`
- Secondary text: `#717873`
- Borders: `#E2E5E0`
- Primary accent: `#365D4D`
- Muted success: `#E6F0E9` (text `#23533A`)
- Muted warning: `#F4EFE1` (text `#6D5419`)
- Muted danger: `#F5E8E6` (text `#8A2C23`)

## 3. Typography
- Font family: `Inter` (`next/font/google`), monospace `JetBrains Mono` for codes/invoice numbers.
- Tabular figures enabled on numeric cells.

## 4. All 20 Motion for React Animation Patterns
All wrapped in `<MotionConfig reducedMotion="user">` so `prefers-reduced-motion` is respected globally.

1. **Hamburger to X** (`MobileNavToggle`) — Mobile header drawer toggle.
2. **Bubble Tab Bar** (`MobileBubbleTabBar`) — Mobile bottom navigation active pill.
3. **Sidebar Collapse** (`DesktopSidebar`) — Smooth desktop sidebar width collapse/expand.
4. **Radial Menu** (`QuickActionRadialMenu`) — Quick-create trigger for Trip, Order, Expense, Invoice (with accessible list fallback).
5. **Cascade Dropdown** (`CascadeSelect`) — Dependent Customer → Quarry → Material → Rate selection.
6. **Breadcrumb Expand** (`BreadcrumbBar`) — Expandable collapsed breadcrumb segments.
7. **Bottom Sheet Menu** (`BottomSheet`) — Mobile filters and contextual actions.
8. **3D Flip Menu** (`FlipInfoCard`) — Secondary quick-info / summary flip surface (never hides primary actions).
9. **Context Menu** (`RecordContextMenu`) — Right-click / keyboard contextual menu on table rows.
10. **Command Palette** (`CommandPalette`) — Global `Ctrl+K` / `Cmd+K` search and navigation.
11. **Label Tab Expand** (`LabelTabGroup`) — Segmented tabs expanding active label smoothly.
12. **Hide-on-Scroll Bar** (`HideOnScrollHeader`) — Mobile header hiding on downward scroll, revealing on upward scroll.
13. **Dock Magnify** (`QuickAccessDock`) — Subtle desktop quick-access dock.
14. **Drill-down Menu** (`DrillDownMenu`) — Hierarchical navigation through Settings/Reports categories.
15. **Worm Pagination** (`WormPagination`) — Smooth sliding indicator across table page numbers.
16. **Bouncy Tab Icons** (`NavIconButton`) — Restrained icon micro-interaction on navigation focus/active.
17. **Side Rail Marker** (`SidebarNavItem`) — `layoutId` active rail indicator in sidebar.
18. **Kebab Pop** (`KebabMenu`) — Three-dot contextual action popover on rows.
19. **Swipe Tabs** (`SwipeTabs`) — Touch-friendly mobile tab switching.
20. **Chip Scroller** (`FilterChipScroller`) — Smooth horizontal scrolling active filter chips.
