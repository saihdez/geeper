<!-- Bajado de https://craft.wiki/apps/wordcraft/default-new-document/ el 2026-12-16 con «pnpm craft-wiki». Texto de Craft Wiki, CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/). No editar a mano. -->

# Set up your default new document

You can set up WordCraft so that new documents start the way you want. There are two ways to do it, depending on what you need:

| You want | Use | Where you’ll find it |
| --- | --- | --- |
| Your own font, heading styles and theme on an empty page | Default formatting | Every new blank document, automatically |
| Text, a header or a logo already on the page, such as a letterhead | A personal template | **File › New**, under **Personal** |

A new blank document is always empty. WordCraft can’t yet put your own text, header or logo into it automatically, so use a personal template for those.

To skip the Start screen and go straight to your page, see Open WordCraft ready to work.

You need WordCraft 0.21.0 or newer to set default formatting. See [Install and update](https://craft.wiki/apps/wordcraft/install-update/).

## Set the formatting for every new document

This example makes new documents use Georgia, 11 pt, with headings to match.

### 1. Choose your font

1. On the **Home** tab, click the small icon in the bottom-right corner of the **Font** group to open the **Font** dialog.

2. Choose the font and size you want.

3. Click **Set As Default**, not **OK**. **OK** formats only the document you’re in.

### 2. Apply it to all new documents

Choose **All documents based on the Normal template?** and click **OK**. **This document only?** is selected at first, so make sure you change it. To go back to the Font dialog with your choices still in it, click **Cancel**.

### 3. Change your headings

Headings have their own font, so set each one you use.

1.
In the **Styles** gallery on the **Home** tab, right-click **Heading 1** and choose **Modify…**.

2.
Choose the font, size, color and spacing.

3.
Tick **New documents based on this template**, then click **OK**. Without the tick, only the open document changes.

Do the same for **Heading 2**, **Title** and any other styles you use.

**Undo** reverses the change in the open document, but new documents keep it. To change a default back, set it again or [reset your defaults](https://craft.wiki/apps/wordcraft/default-formatting/#reset-to-the-built-in-formatting).

### 4. Choose a theme and style set (optional)

A style set and theme change the look of all your styles at once.

1.
On the **Design** tab, pick a theme, style set and paragraph spacing.

2.
In the **Document Formatting** group, click **Set as Default**.

3.
Click **OK** to use them for all new documents.

### 5. Check it

Press **Ctrl+N** (**⌘N** on a Mac) and type a few words. The new document uses your formatting, and so will every blank document from now on, including after you restart WordCraft.

Documents you’ve already saved keep their own formatting.

## Start from a document with content in it

Use a personal template for a letterhead, a report cover, meeting notes or anything else that starts with something on the page. Personal templates are available in the desktop app, not the web version.

### 1. Make the document

Start a new document and add everything you want in every copy: the header and footer, your logo, the margins and any placeholder text. Leave out anything that changes each time.

### 2. Save it as a template

1.
Choose **File › Save As**, then click **Save as Word Template…**.

2.
Give the template a name, such as `Letterhead`, and save it in the folder WordCraft suggests.

3.
Close the document. The window now has the template itself open, so anything you type and save there changes the template.

### 3. Start a document from it

Choose **File › New** and click your template under **Personal**. If it isn’t listed, click **Refresh**.

WordCraft opens a new, untitled copy. Saving it asks for a name, so your template stays as it was.

To change the template later, open the `.dotx` file itself with **File › Open**, edit it and save. The folder it’s in is shown in **File › Options › Advanced**, under **File locations**.

## Open WordCraft ready to work

WordCraft normally opens on its Start screen, where you choose what to work on. You can go straight to a new document instead.

### Start with a blank document

Use this if you’ve set your default formatting and want an empty page.

1.
Choose **File › Options › General**.

2.
Under **Start-up**, clear **Show the Start screen when WordCraft starts**.

The next time you open WordCraft, you get a blank document with your default formatting.

To bring the Start screen back, tick the box again.

### Start from your template

WordCraft can’t yet open a personal template when you click the app itself. Until it can, use a shortcut to the template. [Issue #3813](https://github.com/storytold/wordcraft/issues/3813) tracks the request.

1. Find your template in File Explorer or Finder. Its folder is shown in **File › Options › Advanced**, under **File locations**.

2. Make a shortcut to it on your desktop:

3. **Windows 11:** right-click the template and choose **Show more options › Send to › Desktop (create shortcut)**.

4. **Mac:** Control-click the template, choose **Make Alias**, then drag the alias to your desktop.

5. Rename the shortcut if you like, for example to `Meeting notes`.

Double-click the shortcut to open WordCraft on a new, untitled document made from your template. Your template isn’t changed, and saving asks for a name.

Use a shortcut or alias, not a copy of the template. A copy doesn’t pick up changes you make to the original later.

## If it doesn’t work

- **New documents still use the old font.** Repeat step 2 and check that **All documents based on the Normal template?** is selected.

- **Headings still use the old font.** Change each heading style and tick **New documents based on this template**.

- **The Font dialog has no Set As Default button, or it doesn’t ask which documents to change.** Update to WordCraft 0.21.0 or newer.

- **You named your own file `Normal.dotx` and nothing happened.** WordCraft only uses the `Normal.dotx` it creates itself. Follow the steps above instead.

- **Your template shortcut opens another app, such as Microsoft Word.** Your computer opens `.dotx` files with that app. On Windows, right-click the template itself, choose **Open with › Choose another app**, pick WordCraft and click **Always**. On a Mac, select the template, choose **File › Get Info**, pick WordCraft under **Open with** and click **Change All…**.

To undo everything, [reset to the built-in formatting](https://craft.wiki/apps/wordcraft/default-formatting/#reset-to-the-built-in-formatting). Your personal templates aren’t affected.

## Related pages

- [Default formatting reference](https://craft.wiki/apps/wordcraft/default-formatting/): resetting, where the defaults are kept, and commands for AI assistants.

- [Default folder for opening and saving](https://craft.wiki/apps/wordcraft/default-file-location/)
