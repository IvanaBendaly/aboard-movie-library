import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { registerSchema, loginSchema } from '@frame/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../lib/api';
import { useSession } from '../lib/session';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { ErrorState } from '../components/common';
type AuthValues = z.infer<typeof loginSchema> & { dateOfBirth?: string };
export function AuthPage({ register = false }: { register?: boolean }) {
  const { user } = useSession();
  const [params] = useSearchParams();
  const rawNext = params.get('next');
  const next =
    rawNext?.startsWith('/') &&
    !rawNext.startsWith('//') &&
    !rawNext.includes('\\')
      ? rawNext
      : '/library';
  const navigate = useNavigate();
  const client = useQueryClient();
  const schema = register ? registerSchema : loginSchema;
  const form = useForm<AuthValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      email: '',
      password: '',
      ...(register ? { dateOfBirth: '' } : {}),
    },
  });
  const mutation = useMutation({
    mutationFn: (values: AuthValues) =>
      register
        ? api.register(values)
        : api.login({ email: values.email, password: values.password }),
    onSuccess: async (result) => {
      await client.cancelQueries();
      client.removeQueries({ predicate: (q) => q.queryKey[0] !== 'session' });
      client.setQueryData(['session'], result);
      toast.success(register ? 'Welcome to FRAME.' : 'Welcome back.');
      navigate(next, { replace: true });
    },
  });
  if (user) return <Navigate to={next} replace />;
  return (
    <div className="mx-auto grid max-w-4xl gap-10 py-5 md:grid-cols-2 md:gap-16">
      <section className="hidden self-center md:block">
        <p className="eyebrow">YOUR SEAT IS WAITING</p>
        <h1 className="mt-5 text-5xl font-medium leading-tight tracking-tight">
          A little less scrolling.
          <br />
          <span className="text-primary">A little more cinema.</span>
        </h1>
        <p className="mt-6 text-sm leading-7 text-muted-foreground">
          Save a film for later. Keep track of what you’ve watched. Give every
          great story a place in your library.
        </p>
      </section>
      <section className="rounded-2xl border border-border bg-card p-6 sm:p-8">
        <h2 className="text-2xl font-semibold">
          {register ? 'Make yourself at home' : 'Welcome back'}
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {register
            ? 'Create your FRAME account.'
            : 'Sign in to your movie library.'}
        </p>
        <form
          className="mt-7 space-y-5"
          onSubmit={form.handleSubmit((values) => mutation.mutate(values))}
          noValidate
        >
          <label className="field-label">
            Email
            <Input
              type="email"
              autoComplete="email"
              aria-label="Email"
              {...form.register('email')}
              aria-invalid={!!form.formState.errors.email}
              aria-describedby="email-error"
            />
            <span id="email-error" className="field-error">
              {form.formState.errors.email?.message}
            </span>
          </label>
          <label className="field-label">
            Password
            <Input
              type="password"
              autoComplete={register ? 'new-password' : 'current-password'}
              aria-label="Password"
              {...form.register('password')}
              aria-invalid={!!form.formState.errors.password}
              aria-describedby="password-error"
            />
            <span id="password-error" className="field-error">
              {form.formState.errors.password?.message}
            </span>
            {register && (
              <span className="text-xs font-normal text-muted-foreground">
                Use 12–128 characters.
              </span>
            )}
          </label>
          {register && (
            <label className="field-label">
              Date of birth
              <Input
                type="date"
                aria-label="Date of birth"
                max={new Date().toISOString().slice(0, 10)}
                {...form.register('dateOfBirth')}
                aria-invalid={!!form.formState.errors.dateOfBirth}
                aria-describedby="dob-error dob-help"
              />
              <span id="dob-error" className="field-error">
                {form.formState.errors.dateOfBirth?.message}
              </span>
              <span
                id="dob-help"
                className="text-xs font-normal leading-5 text-muted-foreground"
              >
                Your date of birth determines which movies you can access. It
                cannot be changed here later.
              </span>
            </label>
          )}
          {mutation.error && <ErrorState error={mutation.error} />}
          <Button
            className="w-full"
            size="lg"
            disabled={mutation.isPending}
            type="submit"
          >
            {mutation.isPending
              ? 'Please wait…'
              : register
                ? 'Create account'
                : 'Sign in'}
            <ArrowRight className="rtl:-scale-x-100" />
          </Button>
        </form>
        <p className="mt-6 text-center text-sm text-muted-foreground">
          {register ? 'Already a member?' : 'New to FRAME?'}{' '}
          <Link
            className="text-primary underline underline-offset-4"
            to={`${register ? '/login' : '/register'}?next=${encodeURIComponent(next)}`}
          >
            {register ? 'Sign in' : 'Create an account'}
          </Link>
        </p>
        <p className="mt-6 flex items-center justify-center gap-2 text-xs text-muted-foreground">
          <ShieldCheck size={14} />
          Your session stays in a secure cookie.
        </p>
      </section>
    </div>
  );
}
