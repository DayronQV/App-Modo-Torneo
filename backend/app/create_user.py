"""Crear una cuenta local sin escribir la contraseña en argumentos o archivos."""

import argparse
from getpass import getpass

from pydantic import EmailStr, TypeAdapter, ValidationError

from .auth import password_hasher
from .database import connect


def main() -> None:
    parser = argparse.ArgumentParser(description="Crear una cuenta de Modo Torneo")
    parser.add_argument("--correo", required=True)
    parser.add_argument("--nombre", required=True)
    parser.add_argument("--rol", choices=("participante", "organizador"), required=True)
    args = parser.parse_args()
    email = args.correo.strip().lower()
    name = args.nombre.strip()
    if not email or not name:
        parser.error("El correo y el nombre son obligatorios.")
    try:
        email = str(TypeAdapter(EmailStr).validate_python(email))
    except ValidationError:
        parser.error("Introduce una dirección de correo válida.")
    password = getpass("Contraseña: ")
    if not password or password != getpass("Repite la contraseña: "):
        parser.error("Las contraseñas deben coincidir y tener contenido.")
    with connect() as db:
        db.execute(
            """INSERT INTO usuarios (correo, nombre, contrasena_hash, rol)
               VALUES (%s, %s, %s, %s)""",
            (email, name, password_hasher.hash(password), args.rol),
        )
    print("Cuenta creada.")


if __name__ == "__main__":
    main()
