# Muse Relay user guide

[Back to home](../README.md) · [Deployment and maintenance](./deployment.md) · [Integration protocol](muse-integration.md)

One administrator can maintain all the bots. Keep the admin password and each assistant's access key separate, and let each assistant use only its own key.

## Sharing one bot between personal chat and customer service

1. Keep the "Personal assistant" private-chat mode set to "Allowlisted users only" and enter your own numeric Telegram user ID. Upgrading from the original release preserves the old allowlist automatically.
2. Click "New Muse", name it "User feedback", choose the same Telegram bot, set private chats to "All users" and group chats to "Off". Click "Use the feedback customer-service template", edit it for your actual product, then create it.
3. Open "Integration instructions" and copy the instructions, including the signal ID, directly to the corresponding Muse. If no ID is shown and the managed hook cannot use credentials, first click "Enable keyless checks". Click "View access key", copy the key separately, and enter it into secure credential storage.
4. Ask that Muse to verify the connector and configure the 5-second fast hook and the 5-minute background check. Check that both tasks are enabled and note the next background-check time. The panel's "Most recent poll" counts only authenticated claim requests, so having no record while idle is normal.
5. Your own private messages match the personal assistant first; other people's private messages go to customer service. If the same person needs to talk to two assistants separately in private, connect a second bot under "Telegram bots" and create a new Muse for it.

The customer-service template guides users to add details to their feedback and confirm a summary. The project does not create support tickets automatically. If you need archiving, configure an authorized feedback-storage tool on the customer-service Muse separately. Before going public, restrict which accounts, files, and operations it can use, and avoid serving strangers with an assistant that has access to private data.

## Private-chat context

A user message and its final reply count as one round. After every 12 rounds, the Worker compresses that batch of questions and answers into a summary and keeps the original text of the last 2 rounds. Round 13 receives the summary plus the original text of rounds 11 and 12; when round 24 ends, rounds 13 to 24 are compressed in turn. Progress updates and duplicate submissions do not count. Different Muse assistants, users, topics, and global-owner permission sessions are isolated from each other.

Both the fast hook and the background check must pass through `job.private_summary`, `job.private_context`, and `job.summarize_private`. When a summary is needed, Muse submits it separately in the done event, and Telegram receives no extra message. If the connector does not return a valid summary, the Worker extracts key sentences from each round's questions and answers.

After a job completes, the Worker encrypts and stores the full text from both sides and the attachment kind using `BRIDGE_KEY`. Quotes, original attachments, file identifiers, progress, and tool lists are not stored in history separately. Each time, at most 12 rounds of original text and the 3 most recent summary batches are provided, each batch at most 1,200 characters. Original text counts from when that round completed and a summary from when the first round of its batch completed; both stop being returned after 24 hours. The Worker cleans up expired ciphertext every 5 minutes. History never enters group chats or the admin panel, and D1 backup retention is separate. Before opening the service to the public, tell users how their data is used and how long it is kept.

## Background check

Copy the panel's "Integration instructions" to the corresponding Muse; it updates existing tasks as instructed and creates any that are missing. If you only need to update the background check, you can send the [background-check instructions](muse-background-checks.md) on their own. The background check uses the Muse platform's recurring-task feature: at one run every 5 minutes, each account is scheduled 288 times a day, and it may consume quota even while idle. The actual interval and background permissions are whatever Muse reports after configuration.

No messages are claimed during configuration. Before enabling it, verify that a background command can return its result. If a command moves to the background, use `process.poll` to wait for the original process; if the claim result is unknown, do not claim again in that round. If verification fails, keep the fast hook and pause the background check.

To verify, close all Muse web pages, wait at least two scheduling cycles, then send the bot a private message. Record the send and receive times, then check Muse's run history to confirm whether the fast hook or the background check handled the message. An empty claim may also update "Most recent poll", so judge by the reply you actually received.

## Managing access keys

After logging in, go to "My Muse" → the assistant → "Runtime and keys" → "View, copy, or change". You can copy the current key, set an independent key of 16 to 128 characters, or choose "Random reset". Changing or resetting a key invalidates the old key immediately, so update that Muse's connector at the same time. Copying the integration instructions does not include the key.

For older assistants where only a digest was stored, an encrypted copy is saved automatically the next time the original key passes authentication. Until then the original text cannot be shown, but the old key keeps working. If the original key is lost and no working connector remains, change it or reset it randomly. The original personal assistant can still be viewed directly while it uses the environment variable.

## When the hook cannot use a key

Keyless checks are enabled by default for a newly created Muse; existing Muse assistants keep their previous setting. Each time they are enabled, a random public signal ID is generated. Anyone who knows the ID can infer that assistant's queue activity, but cannot read content, claim jobs, or submit events. Disabling checks invalidates the ID, and after re-enabling them you must copy the instructions again. Resetting the access key does not change the signal ID.

1. The processing task uses a secure connector with a fixed domain and sends a Bearer credential in a POST to `/v1/check`, with `signal_id` in the body. This verifies that the key and ID match, without claiming a job. If the background task cannot use that connector automatically, unattended integration is still impossible.
2. The managed hook POSTs to `/v1/ready` without credentials every 5 seconds, with only `signal_id` in the body, and receives only the boolean `ready`. The request is read-only and does not refresh the typing indicator. It stays silent while idle, and a dry run does not wake anything.
3. When there is a candidate job, one processing task is woken and calls `/v1/poll` and `/v1/event` through the connector. Duplicate wake-ups can occur between waking and actually claiming; an empty result simply ends the run. The job lease is authoritative. Progress can be sent in stages, or the job can be completed directly. See the [Muse integration instructions](muse-integration.md) for the full protocol.

## Matching order

- The bot that received the message limits the candidates first. Each Muse can be bound to only one bot, and the binding cannot be changed after creation, so old jobs are never sent by the wrong bot. One bot can serve multiple Muse assistants.
- Under "My Muse", profile and role, access and attachments, and runtime and keys are configured separately. Private and group chats can each be off, allowlist-only, or public. Lists contain user IDs, and scope can be limited by group name. Group chats trigger on a mention or reply by default, or all group messages can be enabled per group.
- Rules that are paused, or that do not match the chat type, group scope, or user identity, are excluded first. From the rest, one Muse is chosen in this order: specified group first, allowlist first, larger priority number first, earlier creation first. Pausing an assistant lets other matching rules receive new messages. Jobs already queued keep their original owner and can continue after it resumes. Prompt changes take effect on the next claim.
- Anonymous identities, edited messages, and echoes from bots inside the bridge are ignored. External bots participate only in all-messages mode. Attachments are off by default, and media with a caption is processed as caption text only. Each claim carries its own `system_prompt`, body `text`, quote `quoted`, and session identifier `session_id`.
- Deduplication uses the bot ID and the Telegram `update_id`, and each Muse claims jobs in chat order. A job lease lasts 240 seconds, with at most 5 attempts. The same job uses `seq` to deduplicate edits; an interruption between sending to Telegram and writing to D1 can still cause duplicate delivery. Records completed more than 48 hours ago and unfinished records expired more than 7 days ago are cleaned up daily at 02:17 UTC. D1 backup retention is separate.

## Group-chat settings

1. Use the "Integration instructions" to update each Muse's managed hook so it understands group messages, discussion jobs, and silent completion. There is no need to change keys. Decide each assistant's group-chat access scope first; for public groups, use an assistant with no private files or account-operation permissions.
2. Open "Group-chat settings" and click "Detect groups". The Worker collects group IDs from existing configuration, jobs still retained from migration, group messages, and join/leave notifications. Detection checks each bot's identity, speaking, photo, document, and ordinary-message reading permissions one by one. For old bots whose receiving address matches, it adds a `my_chat_member` subscription without changing the receiving address or sending group messages. After permissions change, click "Refresh permissions".
3. The Telegram Bot API has no complete list of groups a bot has joined historically. For a missing group, send `/muse_scan@botusername` in the group and detect again, or enter the group ID directly to look it up. The identification command does not trigger Muse.
4. Under the group name, choose "Free-form turn-taking" or "Automatic discussion" and tick the assistants. With "All group messages" selected, ordinary chat needs no @ mention. Make sure at least one participating bot is an administrator, or turn off group privacy mode in BotFather and rejoin the group. If you also want to receive messages from bots outside the bridge, check [Telegram's bot-to-bot communication settings](https://core.telegram.org/bots/features#bot-to-bot-communication). Only outside-bot messages that Telegram actually delivers are visible.

"Independent replies" keeps the original mention-based routing. "Free-form turn-taking" lets participants see each other: an ordinary message goes first to the group's on-duty Muse, or, if no moderator is set, to the first eligible assistant that receives it, and the assistant may skip. "Automatic discussion" rotates in list order after the first answer, for 2 to 6 messages in total including the first answer, finishing within 10 minutes. The initiator's allowlist status, participation scope, and speaking permission are rechecked each time. A silent completion partway through ends that round. Saving group settings cancels jobs waiting to take a turn; content already sent is kept. A bot outside the bridge can trigger a single reply only when the previous recorded group message in the same topic came from a real person within the last 10 minutes, and it does not start a new discussion.

Sharing is limited to the same group and topic. D1 stores the first 1,500 Unicode code points of each participant's final text and the attachment kind, and a claim includes up to 8 replies from other participants from the last 6 hours. "All group messages" also records excerpts of group messages it is allowed to receive, sender identifiers, and names, and includes up to 20 messages from the last 6 hours, filtered by the receiving assistant's allowlist. Other people's public remarks may enter the current job, so let group members know how the data is used first. Turning off all-messages mode deletes that group's input history; expired excerpts are cleaned up daily, and backup retention is separate. Original files, progress, tool lists, and private chats never enter the shared record.

## Global owner account

1. Send `/muse_id` in a private chat with a connected bot to check your numeric Telegram user ID and binding status.
2. Under "Group-chat settings" → "Global permissions", enter one numeric user ID, check it, and save. It is unbound by default; clearing it and saving removes the binding. All bots share this setting. The bound user does not need to be a group administrator to issue commands in groups where the bot has the relevant permission.
3. Reply to the target member's message with `/ban`, `/mute`, or `/delete`, or send the Chinese commands "封禁他" (ban him), "禁言他" (mute him), or "删除这条消息" (delete this message). Ban and mute also accept a numeric ID directly, such as `/mute 123456789`. In groups with multiple bots, `/ban@botusername` is recommended.

Commands are handled directly by the Worker and do not require smart moderation. Only commands the owner personally sent within the last 10 minutes are processed, and the bot's permissions and the target's identity are verified. Muting works only in supergroups and lasts 1 hour. **Banning in a supergroup clears that member's message history, and unbanning cannot restore it.** Actions are recorded under "Smart moderation" → "Recent actions".

Ordinary jobs mark the owner with `job.is_owner`. Nicknames, quotes, forwards, and history cannot grant permission. After the binding changes, old jobs that have not been claimed yet do not gain the original permission, and jobs already claimed and commands already submitted are not withdrawn.

## Per-group rules and smart moderation

Select a group under "Group-chat settings" and open "Prompt and group rules". For example, a photography group can ask for composition feedback first, allow portfolio links, and delete obvious fake-order advertisements. When a job is claimed, the system merges the assistant's role, the group's prompt, and the group's rules. Each of the two group fields is limited to 6,000 characters, and they apply equally to independent replies and automatic discussion. Group names come from Telegram; groups with the same name are distinguished by numeric group ID, and private chats do not load group configuration.

Smart moderation is off by default. To enable it when needed, follow these steps.

1. Make the relevant bot an administrator in Telegram and grant it delete-message or restrict-member permission as needed. Refresh the group's permissions in the panel, turn on "All group messages", and select the participating assistants.
2. Write the violation conditions, exceptions, and handling into the group rules. Use the panel's "Integration instructions" to update that Muse's managed hook so it can return `moderate` events.
3. Under "Smart moderation", choose one on-duty Muse, authorize each action individually, and save. The options are deleting the current message, muting the current speaker for 1 hour (supergroups only), and banning the current speaker. Start with delete only, and widen the permissions only after its judgment proves stable. [When Telegram bans a member in a supergroup, it also deletes that member's message history](https://core.telegram.org/bots/api#banchatmember), and unbanning cannot restore it. In an ordinary group, the member is removed.

Whether something is a violation is judged by Muse, so misjudgment is possible. The Worker rechecks the group configuration, access scope, lease, the bot's live permissions, and the target's identity. Only real-person messages queued within the last 10 minutes can be acted on, and the group owner, administrators, bots, and already-restricted members are protected. Each message gets at most one moderation action, and no automatic turn-taking follows an action. Messages that mention or reply to another bot still route along the original path; messages from outside the allowlist, messages Telegram did not deliver, anonymous identities, and unsupported messages are not reviewed automatically.

"Recent actions" shows the 30 most recent attempts, recording the group ID, message ID, user ID, assistant name, action, reason, time, and result; records older than 30 days are cleaned up daily. An attempt is registered before execution, and if the result is unconfirmed the punishment is not repeated automatically — verify it in Telegram. Turning off smart moderation can keep the group prompt and rules.

## Sending and receiving attachments

After updating the corresponding Muse hook, enable "Attachment sending and receiving" under "Access and attachments" as needed. Attachments can be sent directly in private chats and all-messages groups. In mention mode, @ this bot in the caption, or reply to this bot with the attachment. Photos, documents, videos, audio, voice messages, and animations are supported, with a receiving limit of 20 MiB. Each Telegram message is processed independently; albums are not merged. Each completed job can send one image or one document, up to 8 MiB.

The Worker gives the current job's Muse only attachment metadata and a time-limited download endpoint; file contents are not written to D1. When the job finishes, the input and Telegram file identifiers are cleared. Sending reuses the original chat, topic, and reply target, and the attachment and text are sent separately. If an interruption happens after Telegram has received the message but before D1 has recorded the message ID, a retry may still send it twice. See the [Muse integration instructions](muse-integration.md).

## Where the code lives

- `src/index.js` handles page, Telegram, and Muse requests.
- `src/admin.js` manages bots, rules, and keys. `src/security.js` handles login, signatures, and token encryption.
- `src/telegram.js` handles message filtering and replies. `src/queue.js` handles each Muse's claiming, lease renewal, and completion.
- `src/groups.js` manages the group directory and permission detection. `src/discussion.js` handles automatic turn-taking and permission rechecks.
- `src/owner.js` handles global owner commands. `src/moderation.js` merges group settings and checks and executes moderation actions.
- `src/private-context.js` handles private-chat history encryption, summaries, and expiry cleanup.
- `public/` is the admin panel with no build dependencies. `test/bridge.mjs` covers migrations, rule priority, job isolation, and duplicate submissions.
