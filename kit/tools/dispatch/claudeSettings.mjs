// The settings file given to a Claude session without a screen: it may not read the keys and tokens of the machine.
// Honest limit: a deny rule on Read and Edit does not stop a shell command; the real isolation is a separate account.
export const DENIED = ['~/.ssh/**', '~/.aws/**', '~/.gnupg/**', '~/.netrc', '~/.npmrc', '~/.config/gh/**', '~/.git-credentials', '~/.claude/.credentials*', '~/.local/state/aiassistant/**'];

export const claudeSettings = () => ({ permissions: { deny: DENIED.flatMap((p) => [`Read(${p})`, `Edit(${p})`]) } });
