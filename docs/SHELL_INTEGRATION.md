# SHELL_INTEGRATION.md

Optional snippets that let Hermit show each tab's current folder. The shell reports its folder
with the OSC 7 escape sequence (`ESC ] 7 ; file://host/path ESC \`) every time it changes, and
Hermit puts the folder name on the tab.

Hermit never edits your dotfiles. Copy the snippet for your shell into its config file yourself;
without it, tabs show only the shell name.

These snippets are untested until the owner has tried them in each shell.

---

## zsh (`~/.zshrc`)

```zsh
_hermit_osc7() {
  local LC_ALL=C url="" ch i
  for (( i = 1; i <= ${#PWD}; i++ )); do
    ch=${PWD[i]}
    if [[ $ch == [[:alnum:]/._~-] ]]; then url+=$ch; else url+=$(printf '%%%02X' "'$ch"); fi
  done
  printf '\e]7;file://%s%s\e\\' "$HOST" "$url"
}
autoload -Uz add-zsh-hook
add-zsh-hook chpwd _hermit_osc7
_hermit_osc7
```

## bash (`~/.bashrc`)

```bash
_hermit_osc7() {
  local LC_ALL=C url="" ch i
  for (( i = 0; i < ${#PWD}; i++ )); do
    ch=${PWD:i:1}
    case $ch in
      [a-zA-Z0-9/._~-]) url+=$ch ;;
      *) printf -v ch '%%%02X' "'$ch"; url+=$ch ;;
    esac
  done
  printf '\e]7;file://%s%s\e\\' "$HOSTNAME" "$url"
}
PROMPT_COMMAND="_hermit_osc7${PROMPT_COMMAND:+; $PROMPT_COMMAND}"
```

## fish (`~/.config/fish/config.fish`)

```fish
function __hermit_osc7 --on-variable PWD
    printf '\e]7;file://%s%s\e\\' (hostname) (string escape --style=url -- $PWD)
end
__hermit_osc7
```

## PowerShell (`$PROFILE`)

```powershell
$global:__HermitPrompt = $function:prompt
function prompt {
    $location = $executionContext.SessionState.Path.CurrentLocation
    $osc7 = ''
    if ($location.Provider.Name -eq 'FileSystem') {
        $path = $location.ProviderPath -replace '\\', '/'
        $uri = [System.UriBuilder]::new('file', [Environment]::MachineName, -1, $path).Uri.AbsoluteUri
        $osc7 = "$([char]27)]7;$uri$([char]27)\"
    }
    "$osc7$(& $global:__HermitPrompt)"
}
```

---

## Tab titles

Programs can also set a tab's title with OSC 0 or OSC 2 (`ESC ] 2 ; title BEL`). Many shell
themes already do; when they do, the title replaces the folder name on the tab.
