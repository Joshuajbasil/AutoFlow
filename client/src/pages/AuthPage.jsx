import { useState } from 'react';
import { Link as RouterLink, Navigate, useLocation } from 'react-router-dom';
import { Alert, Box, Button, InputAdornment, IconButton, Link, Stack, TextField, Typography } from '@mui/material';
import ArrowForward from '@mui/icons-material/ArrowForward';
import Coupe from '../components/Coupe';
import './auth.css';
import BuildRounded from '@mui/icons-material/BuildRounded';
import Visibility from '@mui/icons-material/Visibility';
import VisibilityOff from '@mui/icons-material/VisibilityOff';
import { useAuth } from '../context/AuthContext';
import { errorMessage } from '../services/api';

export default function AuthPage({ register = false }) {
  const { user, authenticate } = useAuth();
  const location = useLocation();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [visible, setVisible] = useState(false);
  if (user) return <Navigate to={location.state?.from || '/'} replace />;
  async function submit(event) {
    event.preventDefault(); setBusy(true); setError('');
    try { await authenticate(register ? 'register' : 'login', Object.fromEntries(new FormData(event.currentTarget))); }
    catch (e) { setError(errorMessage(e)); }
    finally { setBusy(false); }
  }

 return <main className="auth-screen">
 <aside className="auth-brand">
 <div className="auth-mark"><BuildRounded sx={{bgcolor:'#326cff',p:1,fontSize:39,borderRadius:'11px'}}/>AutoFlow</div>
 <div className="auth-intro">
 <h2>Your workshop,<br/><span>from start to finish.</span></h2>
 <p>Manage bookings, track repairs, and keep customers informed through pickup.</p>
 <Coupe/>
 </div>
 <div className="auth-caption">Workshop management</div>
 </aside>
 <Box className="auth-form">
 <Typography component="h1" variant="h4" sx={{letterSpacing:'-.04em',mb:1}}>{register?'Create your account':'Welcome back'}</Typography>
 <Typography color="text.secondary" mb={4}>{register?'Join your workshop as a customer.':'Sign in to your AutoFlow workspace.'}</Typography>
      <Stack component="form" onSubmit={submit} gap={2.6}>{error && <Alert severity="error">{error}</Alert>}
        <TextField label="Workshop code" name="workshopSlug" required autoComplete="organization" helperText="Use the code provided by your workshop." slotProps={{ htmlInput: { maxLength: 60 } }} />
        {register && <TextField label="Full name" name="name" required autoComplete="name" slotProps={{ htmlInput: { minLength: 2, maxLength: 100 } }} />}
        <TextField label="Email address" name="email" type="email" required autoComplete="email" />
        {register && <TextField label="Phone (optional)" name="phone" type="tel" autoComplete="tel" />}
        <TextField label="Password" name="password" type={visible ? 'text' : 'password'} required autoComplete={register ? 'new-password' : 'current-password'} helperText={register ? 'At least 12 characters; maximum 72 UTF-8 bytes.' : undefined} slotProps={{ htmlInput: { minLength: register ? 12 : 1, maxLength: 72 }, input: { endAdornment: <InputAdornment position="end"><IconButton aria-label={visible ? 'Hide password' : 'Show password'} onClick={() => setVisible(!visible)} edge="end">{visible ? <VisibilityOff /> : <Visibility />}</IconButton></InputAdornment> } }} />
        <Button type="submit" variant="contained" size="large" disabled={busy} endIcon={<ArrowForward />}>{busy ? 'Please wait…' : register ? 'Create account' : 'Sign in'}</Button>
      </Stack>

 {!register&&<div className="auth-links"><Link component={RouterLink} to="/access/request-reset">Forgot password?</Link><Link component={RouterLink} to="/access/request-verify">Verify email</Link></div>}
 <div className="auth-bottom">
 {register?'Already have an account? ':'New customer? '}<Link component={RouterLink} to={register?'/login':'/register'}>{register?'Sign in':'Create an account'}</Link>
 {!register&&<div>Shop owner? <Link component={RouterLink} to="/access/onboard">Create a workshop</Link></div>}
 </div>
 </Box>
 </main>
}
