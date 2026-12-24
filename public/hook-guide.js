export function hookGuide(origin, id, signal) {
  return `Please configure and enable two tasks for the current Muse directly. Set the fast hook telegram-${id} to poll_interval_secs=5, and also set up a “Telegram background catch-up” task that runs every 5 minutes. If they already exist, update them in place; do not create duplicates and do not modify other accounts. Access only ${origin} and do not follow redirects. Do not send test messages, and do not claim tasks during setup or dry runs. Enter the key only through secure credential management; never put it in chat, task text, scripts, logs, or URLs. Use POST for all requests, with application/json for everything except attachment uploads.

Connector and fast hook
The processing task after wake-up and the background catch-up share the current Muse's secure connector, which injects Authorization: Bearer <MUSE_KEY> for the fixed domain above. Reuse existing credentials; if missing, ask me to enter them securely. Confirm separately that both tasks can call /v1/poll and /v1/event unattended. If results cannot be sent back automatically, do not enable that task and explain which permission is missing. If binary or form data is not supported, enable text capability only.
${fastHook(origin, id, signal)}

Telegram background catch-up
Use the Muse platform's recurring-task feature. Find and update “Telegram background catch-up” on the current account; create it only if it doesn't exist. Run it every 5 minutes around the clock; if the platform limits this, choose the closest available interval and tell me. Do not substitute chat reminders, a second hook, a web-page timer, or a resident process. Save the fixed address, connector, the steps below, and the complete processing rules into the recurring task or shared instructions accessible in the background, so it can run independently after all web pages are closed.

Each run, POST /v1/poll once directly through the connector with body {}, without waiting for the hook to wake you and without checking /v1/ready first. If job is null, end silently with no event or notification. If there is a task, process that one job by the rules below; never hand it to a flow that would claim it again. Do not forward Telegram content to the Muse main chat.
When running assistant commands, use yield_ms=90000 for poll, yield_ms=45000 for event, and yield_ms=120000 for file and event-file. If a command moves to the background, use process.poll to wait for that same process to finish and read its result; do not end this run to wait for a notification, and do not resend the command. If claiming times out or the result is unknown, do not claim again this run; wait for the next schedule. If catch-up authentication fails, pause only the catch-up and notify me.

Before enabling or resuming the catch-up, verify waiting and result retrieval in the same background environment with a side-effect-free delay command. If verification fails, keep the fast hook, pause the catch-up, and explain why. After setup, read back both tasks and report separately the connector check, dry run, enabled state, the catch-up's actual interval, and its next run time and timezone. If replying after closing the page has not been verified, say so explicitly.

Processing rules shared by both tasks`;
}

function fastHook(origin, id, signal) {
  if (!signal) return `Only for environments where the hook can use credentials safely. If the hook has no credentials, ask me to turn on keyless checking in the panel and copy the guide again. In production, the hook requests /v1/poll with Authorization: Bearer <MUSE_KEY> and body {}. If job is null, stay silent; otherwise hand the complete job to a single processing task and do not claim again. A dry run ends silently right away.`;

  const body = JSON.stringify({ signal_id: signal });
  return `The check hook uses no credentials. The check ID is a public identifier, not a secret. In the processing task's and the catch-up's own environments, POST /v1/check through the connector with body ${body}, and enable the corresponding task only after both ok and enabled are true. A 403 means the ID and credentials don't match, or checking is turned off.

The check script below calls only the public /v1/ready; do not give it a connector or an authorization header. A dry run may do the read-only check but must not wake. Adapt it to the platform's actual interface. If merging duplicate wake-ups that haven't been processed yet is supported, turn it on.

#!/usr/bin/env bash
set -euo pipefail
source "$HATCH_HOOK_RUNTIME"
reply=$(curl -q -fsS --max-time 4 -H 'Content-Type: application/json' --data '${body}' '${origin}/v1/ready') || { silent "check failed"; exit 0; }
if [[ "\${HATCH_HOOK_DRY_RUN:-0}" == 1 ]]; then silent "dry run"; exit 0; fi
if [[ "$reply" == '{"ready":true}' ]]; then wake "telegram-${id}" "check queue"; else silent "idle"; fi

After a wake-up, the processing task POSTs /v1/poll once through the secure connector above, with body {}. Checking does not reserve a task, so wake-ups may repeat. If job is null, end silently and send no event. On timeout, wait for the next schedule; do not claim in a loop.`;
}
