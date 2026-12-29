"""The running version. Release-please writes it into pyproject.toml, and the image
installs the package, so its metadata is the one place to read it (#330)."""

from importlib.metadata import version

APP_VERSION = version("dm-assistant-backend")
