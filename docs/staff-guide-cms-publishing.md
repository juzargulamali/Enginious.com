# Staff guide: publishing in the CMS (short)

**Two parts. Part A is how things work on the live CMS today. Part B is what changes only after the owner approves the Enhancement 04 release. Do not use Part B steps until you are told the release is live.**

## Part A: today (current production)
1. Open the section (for example Clients) and the record. Fill in the fields marked "Needed to publish".
2. **Save draft** keeps your work private. **Save and publish** puts that one record on the site.
3. The first time a section goes from built-in starter content to the CMS, an administrator uses **Review and publish imported content**. It publishes every imported draft at once; if one fails a check, nothing is published.
4. Never publish a client that has not approved the use of its name, and never a logo without logo approval.

## Part B: after the release (proposed, not live)
**Every list** has four filters at the top: Ready to publish, Blocked from publishing, Awaiting section start, Could not be checked. The numbers use the same rules as the editor and the server. A record "Could not be checked" is never shown as ready: reload.

**Start with a few clients (administrators only).**
1. Clients > tick the clients you may name (tick up to 50 per page).
2. Press **Start with selected clients (N)**. A review panel lists exactly those clients and any problem next to each, with a link to the field.
3. Tick "I reviewed these drafts", then **Publish N and switch to the CMS**. Only those N go live. Every other draft stays private.
4. If someone edits, archives or reorders a reviewed client in the meantime, nothing is published and you review again.
5. "Review all N imported drafts" remains for starting with everything. It is a different button on purpose. **Never use it as a way around a message that says starting with selected clients is not installed yet: it would publish every imported draft. Ask an administrator to apply the pending CMS migration instead.** On phones, tick "Select this page (N rows)" above the list to select the rows on the page you are looking at (only that page, at most 50 at once).

**After the section is started:** publish records one by one, or tick several and use **Publish selected** (at most 50 at a time). The result lists each record as done, already live, skipped or failed, with the reason. **Retry failed only** reopens the confirmation for just those.

**Editing many records:** the editor has **Save draft & next**, **Previous** and **Next** within your list, and "Back to results" returns to the same page of the list.

**Order and featured:** "Review live order changes" shows which live items would move or change featured status before anything is applied. It is hidden when nothing is live.

**Several pictures:** choose all the files at once. Each one gets its own description line and its own result; a failed file can be retried without redoing the others.

**Redirects:** paste the Approved rows, press **Check rows**. Each row is reported by number with its reason. Only passing rows are saved, always switched off. Switch them on one by one when ready.

**Content health** starts with "Where to start": what affects visitors now, what blocks publishing, what is waiting for review, and optional improvements.

**Enquiries:** "Could not be loaded" is not the same as "none". Retrying reads the page again and never sends an email.

**Finder and Inside the Build:** each page now says separately what the preview uses (a simulation), what is published, and whether visitors can open it now.
