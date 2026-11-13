import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useAppStore } from '@/store/useAppStore';
import { ROLE_LABELS } from '@/types';
import { useAIAssistant } from '@/components/AIAssistantSidebar';
import { Bot, ChevronDown, Eye, EyeOff, LogOut, Moon, RefreshCw, Sun, User, UserPen } from 'lucide-react';
import { useTheme } from 'next-themes';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { dialogSmMaxMd } from '@/lib/dialogLayout';
import { checkForLiveUpdate, getInstalledBundleInfo } from '@/lib/liveUpdates';
import { isNativePlatform } from '@/lib/platform';
import { cn } from '@/lib/utils';

const GUEST_ID = '__guest__';

export function UserMenu({ compact = false }: { compact?: boolean }) {
  const me = useAppStore((s) => s.me);
  const users = useAppStore((s) => s.users);
  const teams = useAppStore((s) => s.teams);
  const regions = useAppStore((s) => s.regions);
  const authUserId = useAppStore((s) => s.authUserId);
  const logout = useAppStore((s) => s.logout);
  const updatePassword = useAppStore((s) => s.updatePassword);
  const updateUserContactInfo = useAppStore((s) => s.updateUserContactInfo);
  const updateUserAssignment = useAppStore((s) => s.updateUserAssignment);
  const navigate = useNavigate();
  const { theme, setTheme, resolvedTheme } = useTheme();
  const ai = useAIAssistant();
  const isDark = (theme === 'system' ? resolvedTheme : theme) === 'dark';

  const [profileOpen, setProfileOpen] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [regionId, setRegionId] = useState('');
  const [teamId, setTeamId] = useState('');
  const [currentPwd, setCurrentPwd] = useState('');
  const [nextPwd, setNextPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [showCurrentPwd, setShowCurrentPwd] = useState(false);
  const [showNextPwd, setShowNextPwd] = useState(false);
  const [showConfirmPwd, setShowConfirmPwd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [updateBusy, setUpdateBusy] = useState(false);
  const [bundleVersion, setBundleVersion] = useState('');

  const profileUser = users.find((u) => u.id === me.id);
  const canEditProfile = Boolean(authUserId && me.id !== GUEST_ID && profileUser);

  useEffect(() => {
    void getInstalledBundleInfo().then((info) => setBundleVersion(info.version));
  }, []);

  const handleCheckUpdates = async () => {
    setUpdateBusy(true);
    try {
      const result = await checkForLiveUpdate();
      if (result.updated) toast.success(result.message);
      else toast.message(result.message);
      const info = await getInstalledBundleInfo();
      setBundleVersion(info.version);
    } finally {
      setUpdateBusy(false);
    }
  };

  useEffect(() => {
    if (!profileOpen) return;
    const u = useAppStore.getState().users.find((x) => x.id === me.id);
    if (!u) return;
    setName(u.name);
    setEmail(u.email);
    setPhone(u.phone ?? '');
    setRegionId(u.regionId);
    setTeamId(u.teamId);
    setCurrentPwd('');
    setNextPwd('');
    setConfirmPwd('');
    setShowCurrentPwd(false);
    setShowNextPwd(false);
    setShowConfirmPwd(false);
  }, [profileOpen, me.id]);

  const teamsInRegion = teams.filter((t) => t.regionId === regionId);

  const handleRegionChange = (rid: string) => {
    setRegionId(rid);
    const valid = teams.filter((t) => t.regionId === rid);
    setTeamId((prev) => (valid.some((t) => t.id === prev) ? prev : (valid[0]?.id ?? '')));
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!profileUser) return;
    const uid = profileUser.id;

    const pwdAny = currentPwd.length > 0 || nextPwd.length > 0 || confirmPwd.length > 0;
    if (pwdAny) {
      if (!currentPwd || !nextPwd || !confirmPwd) {
        toast.error('To change password, fill current, new, and confirm');
        return;
      }
      if (nextPwd !== confirmPwd) {
        toast.error('New password and confirmation do not match');
        return;
      }
      if (nextPwd.length < 4) {
        toast.error('New password must be at least 4 characters');
        return;
      }
    }

    setBusy(true);
    try {
      updateUserContactInfo(uid, { name: name.trim(), email: email.trim(), phone });

      const teamChanged = teamId !== profileUser.teamId;
      const regionChanged = regionId !== profileUser.regionId;
      if (teamChanged || regionChanged) {
        updateUserAssignment(uid, { regionId, teamId });
      }

      if (pwdAny) {
        updatePassword(uid, currentPwd, nextPwd);
      }

      toast.success('Profile updated');
      setProfileOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save profile');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {!compact && (
        <div className="hidden items-center gap-2 text-sm text-muted-foreground md:flex">
          <span className="max-w-[12rem] truncate font-medium text-foreground lg:max-w-[18rem]">{me.name}</span>
          <Badge variant="outline" className="hidden shrink-0 text-xs font-normal lg:inline-flex">
            {ROLE_LABELS[me.role]}
          </Badge>
        </div>
      )}

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            className={cn(
              'max-w-[9.5rem] text-muted-foreground sm:max-w-none',
              compact ? 'h-10 gap-1.5 px-2 sm:h-9' : 'h-9 gap-1 px-2',
            )}
            aria-label={`Account menu${me.name ? `, ${me.name}` : ''}`}
          >
            <User className="h-5 w-5 shrink-0 sm:h-4 sm:w-4" />
            <span className="min-w-0 truncate text-xs font-medium text-foreground sm:text-sm">
              {me.name?.trim() || 'Account'}
            </span>
            <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-70" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <div className="flex items-center gap-2.5 px-2 py-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
              <User className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-foreground">{me.name?.trim() || 'Account'}</p>
              <p className="truncate text-[11px] text-muted-foreground">{ROLE_LABELS[me.role]}</p>
            </div>
          </div>
          <DropdownMenuSeparator />
          {/* Phone-only: theme + AI moved out of the crowded top bar */}
          <div className="sm:hidden">
            <DropdownMenuItem
              onSelect={() => {
                setTheme(isDark ? 'light' : 'dark');
              }}
            >
              {isDark ? <Sun className="mr-2 h-4 w-4" /> : <Moon className="mr-2 h-4 w-4" />}
              {isDark ? 'Light theme' : 'Dark theme'}
            </DropdownMenuItem>
            {ai ? (
              <DropdownMenuItem
                onSelect={() => {
                  ai.setOpen(true);
                }}
              >
                <Bot className="mr-2 h-4 w-4" />
                AI assistant
                {ai.alertCount > 0 ? (
                  <Badge variant="destructive" className="ml-auto h-5 min-w-5 justify-center px-1 text-[10px]">
                    {ai.alertCount > 9 ? '9+' : ai.alertCount}
                  </Badge>
                ) : null}
              </DropdownMenuItem>
            ) : null}
            <DropdownMenuSeparator />
          </div>
          {canEditProfile && (
            <DropdownMenuItem
              onSelect={() => {
                setProfileOpen(true);
              }}
            >
              <UserPen className="mr-2 h-4 w-4" />
              Edit profile
            </DropdownMenuItem>
          )}
          {canEditProfile && <DropdownMenuSeparator />}
          <DropdownMenuItem
            disabled={updateBusy}
            onSelect={(e) => {
              e.preventDefault();
              void handleCheckUpdates();
            }}
          >
            <RefreshCw className={cn('mr-2 h-4 w-4', updateBusy && 'animate-spin')} />
            {updateBusy ? 'Checking…' : 'Check for updates'}
          </DropdownMenuItem>
          {bundleVersion ? (
            <div className="px-2 py-1.5 text-[10px] text-muted-foreground">
              Web bundle {bundleVersion}
              {isNativePlatform() ? ' · Android' : ' · Web'}
            </div>
          ) : null}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onSelect={() => {
              logout();
              navigate('/login', { replace: true });
            }}
          >
            <LogOut className="mr-2 h-4 w-4" />
            Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={profileOpen} onOpenChange={setProfileOpen}>
        <DialogContent className={cn(dialogSmMaxMd, 'flex max-h-[90vh] flex-col p-0 sm:max-h-[85vh]')}>
          <DialogHeader>
            <DialogTitle>Edit profile</DialogTitle>
            <DialogDescription>
              Update your name, sign-in email, phone, team, and region. Optionally change your password below.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveProfile} className="flex min-h-0 flex-1 flex-col">
            <DialogBody className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="profile-name">Full name</Label>
                <Input
                  id="profile-name"
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  minLength={2}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="profile-email">Sign-in email</Label>
                <Input
                  id="profile-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="profile-phone">Phone</Label>
                <Input
                  id="profile-phone"
                  type="tel"
                  autoComplete="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="Optional"
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label>Region</Label>
                  <Select value={regionId} onValueChange={handleRegionChange}>
                    <SelectTrigger id="profile-region">
                      <SelectValue placeholder="Region" />
                    </SelectTrigger>
                    <SelectContent>
                      {regions.map((r) => (
                        <SelectItem key={r.id} value={r.id}>
                          {r.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Team</Label>
                  <Select value={teamId} onValueChange={setTeamId}>
                    <SelectTrigger id="profile-team">
                      <SelectValue placeholder="Team" />
                    </SelectTrigger>
                    <SelectContent>
                      {teamsInRegion.map((t) => (
                        <SelectItem key={t.id} value={t.id}>
                          {t.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-2 rounded-md border border-border bg-muted/30 p-3">
                <p className="text-xs font-medium text-muted-foreground">Change password (optional)</p>
                <div className="space-y-2">
                  <Label htmlFor="profile-cur-pwd" className="text-xs">
                    Current password
                  </Label>
                  <div className="relative">
                    <Input
                      id="profile-cur-pwd"
                      type={showCurrentPwd ? "text" : "password"}
                      autoComplete="current-password"
                      className="pr-10"
                      value={currentPwd}
                      onChange={(e) => setCurrentPwd(e.target.value)}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="absolute right-1 top-1/2 h-8 w-8 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                      onClick={() => setShowCurrentPwd((v) => !v)}
                      aria-label={showCurrentPwd ? "Hide password" : "Show password"}
                    >
                      {showCurrentPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </Button>
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="profile-new-pwd" className="text-xs">
                    New password
                  </Label>
                  <div className="relative">
                    <Input
                      id="profile-new-pwd"
                      type={showNextPwd ? "text" : "password"}
                      autoComplete="new-password"
                      className="pr-10"
                      value={nextPwd}
                      onChange={(e) => setNextPwd(e.target.value)}
                      minLength={4}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="absolute right-1 top-1/2 h-8 w-8 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                      onClick={() => setShowNextPwd((v) => !v)}
                      aria-label={showNextPwd ? "Hide password" : "Show password"}
                    >
                      {showNextPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </Button>
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="profile-cf-pwd" className="text-xs">
                    Confirm new password
                  </Label>
                  <div className="relative">
                    <Input
                      id="profile-cf-pwd"
                      type={showConfirmPwd ? "text" : "password"}
                      autoComplete="new-password"
                      className="pr-10"
                      value={confirmPwd}
                      onChange={(e) => setConfirmPwd(e.target.value)}
                      minLength={4}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="absolute right-1 top-1/2 h-8 w-8 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                      onClick={() => setShowConfirmPwd((v) => !v)}
                      aria-label={showConfirmPwd ? "Hide password" : "Show password"}
                    >
                      {showConfirmPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </Button>
                  </div>
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                Role ({ROLE_LABELS[me.role]}) is set by an administrator and cannot be changed here.
              </p>
            </DialogBody>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setProfileOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? 'Saving…' : 'Save'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
