function pi --description 'Run Pi in the same-terminal conversation workspace'
    set -l workspace "$HOME/.local/bin/eva-pi"
    if status is-interactive; and test -x "$workspace"; and command -q tmux
        command "$workspace" $argv
    else
        command pi $argv
    end
end
