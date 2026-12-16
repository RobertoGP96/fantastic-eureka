import { Card } from "@/components/ui/card";
import { APP_NAME } from "@/lib/config";
import { LoginForm } from "./login-form";

export default function LoginPage() {
  // Misma condición que el servicio de registro (auth-service.ts).
  const registrationOpen = process.env.ALLOW_REGISTRATION !== "false";
  return (
    <Card padding="none" className="anim-fade-up p-6">
      <div className="mb-5 text-center">
        <h1 className="text-xl font-semibold tracking-tight text-heading">
          {APP_NAME}
        </h1>
        <p className="mt-0.5 text-sm text-muted">
          Inicia sesión para continuar
        </p>
      </div>
      <LoginForm registrationOpen={registrationOpen} />
    </Card>
  );
}
