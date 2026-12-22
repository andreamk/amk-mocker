# Security

The official repository is [andreamk/amk-mocker](https://github.com/andreamk/amk-mocker). Start from its [releases](https://github.com/andreamk/amk-mocker/releases) or the [project website](https://mocker.amkdeveloper.com/). Check the full owner and repository even if a listing ranks highly or shows a passing scan.

## Verify a download

Choose an immutable release. Download the attached `amk-mocker.zip` and replace `TAG` below with the exact release tag. Run both checks with GitHub CLI in the download directory before extracting anything.

```sh
gh release verify TAG -R andreamk/amk-mocker
gh release verify-asset TAG amk-mocker.zip -R andreamk/amk-mocker
```

Stop if either command fails. The automatically generated source archives are outside this verification process. A match confirms that the file came from the release. Review the instructions and code before granting access to private data.

For CLI installation, check that the source is `andreamk/amk-mocker@` followed by the full 40-character commit associated with the release tag. The CLI version and skill names should be explicit. Release notes can still be edited after publication. Use the verified ZIP if you cannot check the command.

## Report a problem

Use [private vulnerability reporting](https://github.com/andreamk/amk-mocker/security/advisories/new) when available. Otherwise email [the maintainer](mailto:a.leoni@amkdeveloper.com). Include the affected tag or commit, operating system, agent, impact and a minimal reproduction. Remove tokens, cookies, session files and private captures. Keep sensitive details out of public issues.

If you encounter a suspected copy, include its listing URL and source without installing it. You can also [notify Vercel](https://vercel.com/contact/security). Stop using a suspicious installation until you establish its origin.
