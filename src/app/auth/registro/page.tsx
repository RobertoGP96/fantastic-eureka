import Link from "next/link";
import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { APP_NAME } from "@/lib/config";
import { RegisterForm } from "./register-form";

export default function RegistroPage() {
  const registrationDisabled = process.env.ALLOW_REGISTRATION === "false";
  return (
    <Card padding="none" className="anim-fade-up p-6">
      {/* Con el registro cerrado cambian también el título y la bajada:
          antes la tarjeta invitaba a crear la cuenta y, debajo, decía que no
          se podía. */}
      <div className="mb-5 text-center">
        <h1 className="text-xl font-semibold tracking-tight text-heading">
          {registrationDisabled
            ? "Registro cerrado"
            : `Crea tu cuenta en ${APP_NAME}`}
        </h1>
        <p className="mt-0.5 text-sm text-muted">
          {registrationDisabled
            ? `Esta instalación de ${APP_NAME} no admite cuentas nuevas`
            : "Solo necesitas un correo y una contraseña"}
        </p>
      </div>
      {registrationDisabled ? (
        <div className="flex flex-col gap-4">
          <Alert tone="warn" className="text-center">
            Pide acceso a quien la administra. Si ya tienes cuenta, puedes
            entrar con ella.
          </Alert>
          <Link
            href="/auth/login"
            className={buttonVariants({ size: "lg", className: "w-full" })}
          >
            Iniciar sesión
          </Link>
        </div>
      ) : (
        <RegisterForm />
      )}
    </Card>
  );
}
