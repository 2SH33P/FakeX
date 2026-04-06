# Design System Document

## 1. Overview & Creative North Star: "The Silent Curator"

This design system is built upon the concept of **"The Silent Curator."** In a world of digital noise, this system seeks to provide an ultra-minimalist, high-end editorial environment where Simplified Chinese typography is treated as a structural element rather than just information. 

By merging the raw impact of "Organic Brutalism" with the precision of "High-Contrast Minimalism," we move away from the generic social media feed. We break the traditional grid through **intentional asymmetry**—using generous negative space to let content breathe and high-contrast typography scales to establish an authoritative voice. This isn't just a platform; it’s a digital gallery for thought.

---

## 2. Colors: Tonal Depth & The "No-Line" Rule

The palette is rooted in absolute contrast: pure blacks and crisp whites, ignited by a singular Cyan/Teal accent. However, "minimalism" does not mean "flatness." We use tonal layering to create a premium feel.

### The "No-Line" Rule
**Explicit Instruction:** Designers are prohibited from using 1px solid borders to section off content. Traditional dividers are the mark of a template. Instead, boundaries must be defined solely through:
- **Background Shift:** Use `surface-container-low` (#f3f3f4) sections against a `surface` (#f9f9f9) background.
- **Intentional Spacing:** Utilize white space as a structural barrier.

### Surface Hierarchy & Nesting
Treat the UI as a series of physical layers. Each inner container should use a slightly different tier to define its importance:
- **Base Layer:** `surface` (#f9f9f9) or `surface-container-lowest` (#ffffff).
- **Secondary Content:** `surface-container` (#eeeeee).
- **Interactive Elevated Elements:** `surface-bright` (#f9f9f9).

### The "Glass & Gradient" Rule
To prevent the UI from feeling sterile, use **Glassmorphism** for floating elements (like the 'Post' composer). Apply `surface-container-lowest` at 80% opacity with a `20px` backdrop-blur. 
*Signature Texture:* For the primary '发送长文章' (Write Article) button, use a subtle linear gradient from `secondary` (#006a64) to `tertiary_container` (#39c5bb) to provide a "jewel-like" polish.

---

## 3. Typography: Editorial Authority

We use the **Inter** family (or a high-quality Chinese Sans-Serif like *Source Han Sans*) to create a rigid, modern hierarchy. Chinese characters are blocky and dense; we counter this with increased line height and letter spacing for headlines.

- **Display (display-lg/md):** Reserved for impactful headers in the 'About' section. High-contrast black (`on-surface`).
- **Headlines (headline-sm):** Used for user names and primary post titles. This creates a bold, editorial entry point.
- **Body (body-lg):** The primary reading weight. Use `on-surface-variant` (#3c4948) for long-form articles to reduce eye strain, while keeping short tweets in `on-surface` (#1a1c1c).
- **Labels (label-md):** Used for metrics (likes/shares). These should be tracked out (letter-spacing) to feel like architectural notations.

---

## 4. Elevation & Depth: Tonal Layering

We eschew traditional shadows in favor of **Tonal Layering**.

- **The Layering Principle:** Place a `surface-container-lowest` card on a `surface-container-low` section. This creates a soft, natural "lift" that feels integrated.
- **Ambient Shadows:** If an element must float (e.g., a modal), use a shadow with a `40px` blur at `4%` opacity, tinted with `surface-tint` (#5e5e5e).
- **The "Ghost Border":** If a container requires definition for accessibility, use the `outline-variant` token at **15% opacity**. A 100% opaque border is strictly forbidden.
- **Glassmorphism:** Navigation sidebars should use a semi-transparent `surface` with a heavy backdrop blur to allow the content feed to peek through, grounding the user in the layout.

---

## 5. Components

### Buttons
- **Primary (发送短推文):** Solid `on-primary-fixed` (#1b1b1b) with `on-primary` (#ffffff) text. Shape: `rounded-full`.
- **Secondary (发送长文章):** Subtle gradient using `tertiary_container` (#39c5bb). This is the "Hero" action.
- **Tertiary:** No background. `on-surface` text with the accent `secondary` color on hover.

### Post Cards & Lists
**Forbid the use of divider lines.** 
- Separate tweets using a `24px` vertical spacing scale or a slight shift to `surface-container-low`.
- Metrics (Like/Share) should use `on-surface-variant` and transition to `tertiary_container` (#39c5bb) only when active.

### Sidebar (主页 / 关于)
- Use `headline-sm` for nav items.
- Active state is indicated by a `4px` wide vertical bar of `tertiary_container` on the far left, rather than a background highlight. This maintains the "Editorial" look.

### Input Fields
- Use a `surface-container-highest` background with `none` for borders. 
- The cursor/caret should always be the accent color (#39c5bb).

---

## 6. Do's and Don'ts

### Do
- **Do** use asymmetrical margins (e.g., a wider left gutter) to create an avant-garde editorial feel.
- **Do** use the `9999px` (full) roundedness for buttons to contrast against the sharp, architectural typography.
- **Do** prioritize the reading experience of Simplified Chinese by ensuring `line-height` is at least `1.6` for body text.

### Don't
- **Don't** use 1px black borders. It cheapens the "High-End" aesthetic.
- **Don't** use pure grey for shadows; always tint them with a hint of the surface color.
- **Don't** crowd the interface. If a screen feels "full," increase the `surface` padding. This system thrives on the luxury of "wasted" space.