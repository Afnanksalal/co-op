'use client';

import { FormEvent, Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowRight, Envelope, Lock } from '@phosphor-icons/react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { LandingBackground } from '@/components/ui/background';
import { clearAllAuthStorage, createClient } from '@/lib/supabase/client';

function safeNext(value: string | null, fallback: string): string {
  if (!value || !value.startsWith('/') || value.startsWith('//')) return fallback;
  return value;
}

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [isLoading, setIsLoading] = useState(false);
  const [isSignUp, setIsSignUp] = useState(searchParams.get('mode') === 'signup');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  useEffect(() => {
    const errorMsg = searchParams.get('message') || searchParams.get('error');
    if (errorMsg) {
      toast.error(decodeURIComponent(errorMsg));
      window.history.replaceState(null, '', '/login');
    }

    const supabase = createClient();

    supabase.auth
      .getSession()
      .then(({ data: { session } }) => {
        if (session) {
          router.replace(safeNext(searchParams.get('next'), '/account'));
        }
      })
      .catch(() => undefined);

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_IN' && session) {
        router.replace(safeNext(searchParams.get('next'), '/account'));
      }
    });

    return () => subscription.unsubscribe();
  }, [router, searchParams]);

  async function handleEmailAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsLoading(true);
    const supabase = createClient();
    const next = safeNext(searchParams.get('next'), '/account');
    const cleanEmail = email.trim().toLowerCase();

    if (isSignUp) {
      const { data, error } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
      });
      if (error) {
        toast.error(error.message);
        setIsLoading(false);
        return;
      }

      if (data.session) {
        toast.success('Account created');
        router.replace(next);
        return;
      }

      // Fallback sign-in immediately when autoconfirm is active
      const signInRes = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });
      if (signInRes.error) {
        toast.error(signInRes.error.message);
      } else {
        toast.success('Account created');
        router.replace(next);
      }
    } else {
      const { error } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });
      if (error) {
        toast.error(error.message);
      } else {
        router.replace(next);
      }
    }

    setIsLoading(false);
  }

  async function resetLocalAuth() {
    setIsLoading(true);
    const supabase = createClient();
    await supabase.auth.signOut().catch(() => undefined);
    clearAllAuthStorage();
    toast.success('Browser session cleared');
    setIsLoading(false);
  }

  return (
    <main className="relative flex min-h-screen bg-background">
      <LandingBackground />

      <section className="hidden w-1/2 border-r border-border/50 p-12 lg:flex lg:flex-col lg:justify-center">
        <Link href="/" className="mb-14 font-serif text-3xl font-semibold tracking-normal">
          Co-Op
        </Link>
        <div className="max-w-md space-y-6">
          <h1 className="font-serif text-5xl font-medium leading-tight tracking-normal">
            Your Co-Op account.
          </h1>
          <p className="text-lg leading-8 text-muted-foreground">
            Manage license access, downloads, and billing from the web. Company work stays inside
            Co-Op Desktop.
          </p>
          <div className="space-y-3 pt-6 text-sm text-muted-foreground">
            {[
              'License access and billing in one account',
              'Desktop activation for your business',
              'Private assistant settings in the app',
              'Company work kept on the computer',
            ].map((item) => (
              <div key={item} className="flex items-center gap-3">
                <span className="h-1.5 w-1.5 rounded-full bg-foreground/50" />
                <span>{item}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="flex flex-1 items-center justify-center p-6 sm:p-8">
        <div className="animate-fade-in w-full max-w-sm">
          <div className="mb-10 lg:hidden">
            <Link href="/" className="font-serif text-2xl font-semibold tracking-normal">
              Co-Op
            </Link>
          </div>

          <div className="mb-8">
            <h2 className="font-serif text-3xl font-medium tracking-normal">
              {isSignUp ? 'Create your account' : 'Sign in to Co-Op'}
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">
              {isSignUp
                ? 'Use this account for license access, downloads, and billing.'
                : 'Open your account center and license details.'}
            </p>
          </div>

          <div className="space-y-6">
            <form onSubmit={handleEmailAuth} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <div className="relative">
                  <Envelope className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="email"
                    type="email"
                    autoComplete="email"
                    placeholder="you@company.com"
                    className="pl-10"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="password">Password</Label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="password"
                    type="password"
                    autoComplete={isSignUp ? 'new-password' : 'current-password'}
                    placeholder={isSignUp ? 'At least 6 characters' : 'Your password'}
                    className="pl-10"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                    minLength={6}
                  />
                </div>
              </div>

              <Button type="submit" className="h-11 w-full" disabled={isLoading}>
                {isLoading ? 'Please wait...' : isSignUp ? 'Create account' : 'Sign in'}
                <ArrowRight weight="bold" className="h-4 w-4" />
              </Button>
            </form>

            <p className="text-center text-sm text-muted-foreground">
              {isSignUp ? 'Already have an account?' : "Don't have an account?"}{' '}
              <button
                type="button"
                onClick={() => setIsSignUp(!isSignUp)}
                className="text-foreground hover:underline"
              >
                {isSignUp ? 'Sign in' : 'Sign up'}
              </button>
            </p>

            <button
              type="button"
              onClick={() => void resetLocalAuth()}
              className="block w-full text-center text-xs text-muted-foreground hover:text-foreground"
            >
              Clear saved browser sign-in
            </button>
          </div>
        </div>
      </section>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-background">
          Loading...
        </div>
      }
    >
      <LoginContent />
    </Suspense>
  );
}
