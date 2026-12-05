# Run after adding folders to queue\ : sends them to GitHub so the cloud poster can see them.
Set-Location $PSScriptRoot
git pull --rebase --autostash
git add -A
git commit -m "add posts" 2>$null
git push
