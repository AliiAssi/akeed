from __future__ import annotations

import inspect
from typing import Any, TypeVar, get_type_hints

T = TypeVar("T")


# The same idea as the container in backend/, without sessions: this service has no database.
class Container:
    def __init__(self) -> None:
        self._bindings: dict[type, type] = {}
        self._instances: dict[type, Any] = {}

    def bind(self, interface: type, implementation: type) -> None:
        self._bindings[interface] = implementation
        self._instances.pop(interface, None)

    def bind_instance(self, interface: type, instance: Any) -> None:
        self._instances[interface] = instance

    def resolve(self, interface: type[T]) -> T:
        if interface not in self._instances:
            implementation = self._bindings.get(interface)
            if implementation is None:
                raise LookupError(f"No binding registered for {interface!r}")
            self._instances[interface] = self._construct(implementation)
        return self._instances[interface]

    def _construct(self, implementation: type) -> Any:
        init = implementation.__init__
        hints = get_type_hints(init)
        names = list(inspect.signature(init).parameters)[1:]
        return implementation(**{name: self.resolve(hints[name]) for name in names})


container = Container()
