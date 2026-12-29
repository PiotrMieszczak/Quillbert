"""The running version. Release-please writes it into pyproject.toml, and the image
installs the package, so its metadata is the one place to read it (#330)."""

from importlib.metadata import PackageNotFoundError, version

try:
    APP_VERSION = version("dm-assistant-backend")
except PackageNotFoundError:  # run from a checkout without an install
    APP_VERSION = "dev"
