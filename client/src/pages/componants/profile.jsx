import { lazy, Suspense, useEffect, useRef, useState } from "react";
import {
  Activity,
  AlertCircle,
  Award,
  Briefcase,
  Building2,
  Calendar,
  Camera,
  CheckCircle2,
  Clock,
  Edit3,
  Eye,
  EyeOff,
  Lock,
  LoaderCircle,
  Mail,
  MapPin,
  Phone,
  Save,
  Shield,
  User,
  X,
} from "lucide-react";
import toast from "react-hot-toast";
import {
  checkUser,
  requestEmailOtp,
  requestPasswordOtp,
  uploadProfileImage,
  updateUser,
  verifyEmailOtp,
  verifyPasswordOtp,
} from "../../api/userAPI";

const DEPARTMENTS = ["Admin", "Inventory", "Production", "HR", "Assembler", "Manager"];
const JOB_ROLES = [
  "Manager",
  "Developer",
  "Designer",
  "Analyst",
  "Executive",
  "Intern",
  "Supervisor",
  "Accountant",
  "Assist-Accountant",
  "Operation-Manager",
  "Head of Operation",
  "Componant Parts Store keeper",
  "Finishing Goods Store keeper",
  "Warranty Incharge",
  "Assemler",
  "Factory Manager",
  "Sales man",
  "Other",
];
const MAX_PROFILE_IMAGE_SIZE_BYTES = 5 * 1024 * 1024;
const PROFILE_IMAGE_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const PROFILE_IMAGE_OUTPUT_SIZE = 512;
const Cropper = lazy(() => import("react-easy-crop"));

const createCroppedImageBlob = (imageUrl, cropArea, imageType) =>
  new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = PROFILE_IMAGE_OUTPUT_SIZE;
      canvas.height = PROFILE_IMAGE_OUTPUT_SIZE;
      const context = canvas.getContext("2d");
      if (!context) {
        reject(new Error("Could not prepare the cropped profile photo."));
        return;
      }

      context.drawImage(
        image,
        cropArea.x,
        cropArea.y,
        cropArea.width,
        cropArea.height,
        0,
        0,
        PROFILE_IMAGE_OUTPUT_SIZE,
        PROFILE_IMAGE_OUTPUT_SIZE,
      );
      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error("Could not create the cropped profile photo."));
        },
        imageType,
        0.92,
      );
    };
    image.onerror = () => reject(new Error("Could not read the selected photo."));
    image.src = imageUrl;
  });

const fieldClass =
  "min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 " +
  "text-sm text-slate-900 outline-none placeholder:text-slate-400 " +
  "focus:border-blue-600 focus:ring-2 focus:ring-blue-100";

const buttonClass =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 " +
  "text-sm font-semibold focus-visible:outline focus-visible:outline-2 " +
  "focus-visible:outline-offset-2 focus-visible:outline-blue-600 " +
  "disabled:cursor-not-allowed disabled:opacity-50";

const primaryButton =
  `${buttonClass} bg-gradient-to-r from-[#122738] to-[#2563eb] text-white ` +
  "shadow-sm shadow-blue-950/10 hover:from-[#183a4d] hover:to-[#1d4ed8]";
const secondaryButton =
  `${buttonClass} border border-slate-200 bg-white text-slate-700 ` +
  "shadow-sm shadow-slate-900/[0.03] hover:border-blue-200 hover:bg-blue-50/60";

const profileStyles = `
  @keyframes ming-profile-rise {
    from { opacity: 0; transform: translateY(12px); }
    to   { opacity: 1; transform: translateY(0); }
  }

  @keyframes ming-profile-dialog {
    from { opacity: 0; transform: translateY(16px) scale(.985); }
    to   { opacity: 1; transform: translateY(0) scale(1); }
  }

  @keyframes ming-profile-backdrop {
    from { background-color: rgb(2 6 23 / 0%); }
    to   { background-color: rgb(2 6 23 / 60%); }
  }

  .ming-profile::before {
    position: absolute;
    inset: 0;
    z-index: 0;
    pointer-events: none;
    content: "";
    background:
      radial-gradient(ellipse at 8% 0%, rgb(59 130 246 / 9%), transparent 34%),
      radial-gradient(ellipse at 96% 14%, rgb(37 99 235 / 7%), transparent 30%);
  }

  .ming-profile > * {
    position: relative;
    z-index: 1;
  }

  .ming-profile dialog::backdrop {
    background-color: rgb(2 6 23 / 60%);
  }

  @media (prefers-reduced-motion: no-preference) {
    .ming-profile .profile-card {
      animation: ming-profile-rise 480ms cubic-bezier(.22,1,.36,1);
      transition:
        transform 360ms cubic-bezier(.22,1,.36,1),
        box-shadow 360ms ease,
        border-color 240ms ease;
    }

    .ming-profile .profile-card:hover {
      transform: translateY(-2px);
      border-color: rgb(147 197 253 / 65%);
      box-shadow: 0 18px 44px rgb(15 23 42 / 8%);
    }

    .ming-profile dialog[open] {
      animation: ming-profile-dialog 320ms cubic-bezier(.22,1,.36,1);
    }

    .ming-profile dialog[open]::backdrop {
      animation: ming-profile-backdrop 180ms ease-out;
    }

    .ming-profile .profile-button {
      transition:
        transform 220ms cubic-bezier(.22,1,.36,1),
        background-color 220ms ease,
        color 220ms ease,
        border-color 220ms ease,
        box-shadow 220ms ease;
    }

    .ming-profile .profile-button:enabled:active {
      transform: scale(.985);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .ming-profile .profile-card,
    .ming-profile .profile-button {
      animation: none !important;
      transition: none !important;
    }

    .ming-profile .animate-pulse,
    .ming-profile .animate-spin,
    .ming-profile .animate-ping {
      animation: none;
    }
  }
`;

export default function Profile() {
  const [userData, setUserData]               = useState(null);
  const [loading, setLoading]                 = useState(true);
  const [loadError, setLoadError]             = useState("");
  const [reloadKey, setReloadKey]             = useState(0);
  const [saving, setSaving]                   = useState(false);
  const [isEditing, setIsEditing]             = useState(false);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [formData, setFormData]               = useState({});
  const [errors, setErrors]                   = useState({});
  const [cropSelection, setCropSelection]     = useState(null);
  const [previewImage, setPreviewImage]       = useState(null);
  const [imageUploading, setImageUploading]   = useState(false);
  const previewImageUrl = useRef(null);
  const cropImageUrl = useRef(null);
  const [passwordData, setPasswordData]       = useState({
    currentPassword: '', newPassword: '', confirmPassword: '',
  });
  const [showPasswords, setShowPasswords]     = useState({
    current: false, new: false, confirm: false,
  });
  const [emailData, setEmailData]             = useState({ email: "", currentPassword: "" });
  const [emailOtp, setEmailOtp]               = useState("");
  const [emailOtpSent, setEmailOtpSent]       = useState(false);
  const [emailOtpEmail, setEmailOtpEmail]     = useState("");
  const [emailBusy, setEmailBusy]             = useState(false);
  const [emailError, setEmailError]           = useState("");
  const [isEditingEmail, setIsEditingEmail]   = useState(false);
  const [passwordStep, setPasswordStep]       = useState("current");
  const [passwordOtp, setPasswordOtp]         = useState("");
  const [passwordOtpEmail, setPasswordOtpEmail] = useState("");
  const [passwordBusy, setPasswordBusy]       = useState(false);
  const [passwordError, setPasswordError]     = useState("");

  useEffect(() => () => {
    if (previewImageUrl.current) URL.revokeObjectURL(previewImageUrl.current);
    if (cropImageUrl.current) URL.revokeObjectURL(cropImageUrl.current);
  }, []);

  useEffect(() => {
    let active = true;

    async function loadProfile() {
      setLoading(true);
      setLoadError("");

      try {
        const response = await checkUser();
        if (active) {
          setUserData(response.data);
          setFormData(response.data);
          setEmailData({
            email: response.data.email || "",
            currentPassword: "",
          });
          setIsEditingEmail(!response.data.emailVerifiedAt);
        }
      } catch (error) {
        if (active) {
          const message =
            error?.response?.data?.message ||
            error?.message ||
            "Could not load your profile.";
          setLoadError(message);
          toast.error(message);
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    loadProfile();
    return () => {
      active = false;
    };
  }, [reloadKey]);

  const validateForm = () => {
    const newErrors = {};
    if (!formData.name?.trim()) newErrors.name = 'Name is required';
    if (formData.phoneNumber && !/^\d{10}$/.test(formData.phoneNumber))
      newErrors.phoneNumber = 'Phone must be 10 digits';
    if (formData.age && (formData.age < 18 || formData.age > 100))
      newErrors.age = 'Age must be between 18 and 100';
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
    if (errors[name]) setErrors(prev => ({ ...prev, [name]: undefined }));
  };

  const clearImagePreview = () => {
    if (previewImageUrl.current) {
      URL.revokeObjectURL(previewImageUrl.current);
      previewImageUrl.current = null;
    }
    setPreviewImage(null);
  };

  const clearCropSelection = () => {
    if (cropImageUrl.current) {
      URL.revokeObjectURL(cropImageUrl.current);
      cropImageUrl.current = null;
    }
    setCropSelection(null);
  };

  const handleImageChange = (event) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    if (imageUploading) return;
    if (file.size > MAX_PROFILE_IMAGE_SIZE_BYTES) {
      toast.error("Image must be 5 MB or smaller.");
      return;
    }
    if (!PROFILE_IMAGE_MIME_TYPES.has(file.type)) {
      toast.error("Choose a JPEG, PNG, or WebP image.");
      return;
    }

    clearCropSelection();
    const localImageUrl = URL.createObjectURL(file);
    cropImageUrl.current = localImageUrl;
    setCropSelection({ file, url: localImageUrl });
  };

  const handleCroppedImageUpload = async (cropArea) => {
    if (!cropSelection || !cropArea || imageUploading) return;

    setImageUploading(true);

    try {
      const croppedBlob = await createCroppedImageBlob(
        cropSelection.url,
        cropArea,
        cropSelection.file.type,
      );
      const extensions = {
        "image/jpeg": "jpg",
        "image/png": "png",
        "image/webp": "webp",
      };
      const extension = extensions[croppedBlob.type];
      if (!extension) throw new Error("The selected photo format is not supported.");

      const croppedFile = new File([croppedBlob], `profile-photo.${extension}`, {
        type: croppedBlob.type,
        lastModified: Date.now(),
      });
      if (croppedFile.size > MAX_PROFILE_IMAGE_SIZE_BYTES) {
        throw new Error("Cropped image must be 5 MB or smaller.");
      }

      clearImagePreview();
      const localImageUrl = URL.createObjectURL(croppedFile);
      previewImageUrl.current = localImageUrl;
      setPreviewImage(localImageUrl);
      clearCropSelection();

      const response = await uploadProfileImage(croppedFile);
      const imageUrl = response.data?.imageUrl;
      if (!imageUrl) throw new Error("The server did not return the uploaded image.");

      setUserData((previous) => ({ ...previous, imageUrl }));
      setFormData((previous) => ({ ...previous, imageUrl }));
      toast.success(response.data.message || "Profile photo updated.");
    } catch (error) {
      toast.error(
        error?.response?.data?.message ||
        error?.message ||
        "Could not upload your profile photo."
      );
    } finally {
      clearImagePreview();
      setImageUploading(false);
    }
  };

  const getPasswordStrength = (password) => {
    if (!password) return { score: 0, label: '', color: '' };
    let score = 0;
    if (password.length >= 8)          score++;
    if (/[A-Z]/.test(password))        score++;
    if (/[0-9]/.test(password))        score++;
    if (/[^A-Za-z0-9]/.test(password)) score++;
    const levels = [
      { label:'Very Weak', color:'bg-red-500'    },
      { label:'Weak',      color:'bg-orange-500' },
      { label:'Fair',      color:'bg-yellow-500' },
      { label:'Good',      color:'bg-blue-500'   },
      { label:'Strong',    color:'bg-green-500'  },
    ];
    return { score, ...levels[score] };
  };

  const sendEmailVerificationCode = async (event) => {
    event?.preventDefault();
    if (emailBusy) return;

    setEmailBusy(true);
    setEmailError("");

    try {
      const email = emailData.email.trim().toLowerCase();
      const response = await requestEmailOtp(email, emailData.currentPassword);
      setEmailData((previous) => ({ ...previous, email }));
      setEmailOtp("");
      setEmailOtpSent(true);
      setEmailOtpEmail(response.data.maskedEmail || email);
      toast.success(response.data.message || "Verification code sent.");
    } catch (error) {
      setEmailError(
        error?.response?.data?.message || "Could not send the verification code."
      );
    } finally {
      setEmailBusy(false);
    }
  };

  const verifyEmailAddress = async (event) => {
    event.preventDefault();
    if (emailBusy) return;

    setEmailBusy(true);
    setEmailError("");

    try {
      const response = await verifyEmailOtp(emailOtp.trim());
      setUserData((previous) => ({
        ...previous,
        email: response.data.email,
        emailVerifiedAt: response.data.emailVerifiedAt,
        username: response.data.username,
      }));
      setFormData((previous) => ({
        ...previous,
        email: response.data.email,
        emailVerifiedAt: response.data.emailVerifiedAt,
        username: response.data.username,
      }));
      setEmailData({ email: response.data.email, currentPassword: "" });
      setEmailOtp("");
      setEmailOtpSent(false);
      setEmailOtpEmail("");
      setIsEditingEmail(false);
      toast.success(response.data.message || "Email address verified.");
    } catch (error) {
      setEmailError(
        error?.response?.data?.message || "Could not verify the email address."
      );
    } finally {
      setEmailBusy(false);
    }
  };

  const sendPasswordVerificationCode = async () => {
    if (passwordBusy) return;
    setPasswordBusy(true);
    setPasswordError("");

    try {
      const response = await requestPasswordOtp(passwordData.currentPassword);
      const destination = response.data.maskedEmail || "your verified email";
      setPasswordOtpEmail(destination);
      setPasswordStep("otp");
      setPasswordOtp("");
      toast.success(`Verification code sent to ${destination}.`);
    } catch (error) {
      setPasswordError(
        error?.response?.data?.message || "Could not send the verification code."
      );
    } finally {
      setPasswordBusy(false);
    }
  };

  const verifyPasswordCode = async () => {
    if (passwordBusy) return;
    setPasswordBusy(true);
    setPasswordError("");

    try {
      const response = await verifyPasswordOtp(passwordOtp.trim());
      setPasswordStep("new");
      setPasswordOtp("");
      toast.success(response.data.message || "Email verified.");
    } catch (error) {
      setPasswordError(
        error?.response?.data?.message || "Could not verify the code."
      );
    } finally {
      setPasswordBusy(false);
    }
  };

  const handlePasswordChange = async () => {
    if (passwordData.newPassword !== passwordData.confirmPassword) {
      setPasswordError("Passwords do not match.");
      return;
    }
    if (passwordData.newPassword.length < 8 || passwordData.newPassword.length > 128) {
      setPasswordError("Password must be between 8 and 128 characters.");
      return;
    }

    if (passwordBusy) return;
    setPasswordBusy(true);
    setPasswordError("");

    try {
      const userId = localStorage.getItem('userId');
      await updateUser(
        userId,
        {
          currentPassword: passwordData.currentPassword,
          newPassword: passwordData.newPassword,
        },
        'updatePassword'
      );
      toast.success("Password changed successfully.");
      setShowPasswordModal(false);
      setPasswordData({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setPasswordStep("current");
      setPasswordOtp("");
      setPasswordError("");
    } catch (error) {
      setPasswordError(
        error?.response?.data?.message || "Could not change your password."
      );
      if (error?.response?.data?.code === "PASSWORD_OTP_REQUIRED") {
        setPasswordStep("current");
      }
    } finally {
      setPasswordBusy(false);
    }
  };

  const startEmailChange = () => {
    setEmailData({ email: userData?.email || "", currentPassword: "" });
    setEmailOtp("");
    setEmailOtpSent(false);
    setEmailOtpEmail("");
    setEmailError("");
    setIsEditingEmail(true);
  };

  const cancelEmailChange = () => {
    setEmailData({ email: userData?.email || "", currentPassword: "" });
    setEmailOtp("");
    setEmailOtpSent(false);
    setEmailOtpEmail("");
    setEmailError("");
    setIsEditingEmail(false);
  };

  const focusEmailSection = () => {
    setShowPasswordModal(false);
    setIsEditingEmail(true);
    const section = document.getElementById("profile-email-security");
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    section?.scrollIntoView({
      behavior: reduceMotion ? "auto" : "smooth",
      block: "center",
    });
  };

  const openPasswordModal = () => {
    setPasswordData({ currentPassword: "", newPassword: "", confirmPassword: "" });
    setPasswordStep("current");
    setPasswordOtp("");
    setPasswordError("");
    setShowPasswordModal(true);
  };

  const handleUpdateUser = async () => {
    if (!validateForm()) { toast.error('Please fix the errors before saving'); return; }
    setSaving(true);
    try {
      const userId = localStorage.getItem('userId');
      const response = await updateUser(userId, formData, 'updateDetails');
      setUserData(response.data);
      setIsEditing(false);
      toast.success('Profile updated successfully');
    } catch {
      toast.error('Failed to update profile');
    } finally {
      setSaving(false);
    }
  };

  const handleCancelEdit = () => {
    setFormData(userData);
    setIsEditing(false);
    setErrors({});
  };

  const getInitials = (name) => {
    if (!name) return 'U';
    return name.split(' ').map(n => n[0]).slice(0, 2).join('').toUpperCase();
  };

  const calculateProfileCompletion = () => {
    if (!userData) return 0;
    const fields = ['name','username','age','phoneNumber','address','department','jobRole'];
    const filled = fields.filter(f => userData[f]).length;
    return Math.round((filled / fields.length) * 100);
  };

  if (loading) return <ProfileSkeleton />;
  if (loadError && !userData) {
    return (
      <main className="ming-profile relative isolate min-h-full overflow-hidden bg-[#f4f8fc] p-3 text-slate-900 sm:p-5 lg:p-8">
        <style>{profileStyles}</style>
        <div className="mx-auto max-w-7xl">
          <section role="alert" className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
            <p className="text-sm text-rose-700">{loadError}</p>
            <button
              type="button"
              className={`${secondaryButton} profile-button mt-4`}
              onClick={() => setReloadKey((key) => key + 1)}
            >
              Try again
            </button>
          </section>
        </div>
      </main>
    );
  }

  const completion = calculateProfileCompletion();

  return (
    <main className="ming-profile relative isolate min-h-full overflow-hidden bg-[#f4f8fc] p-3 text-slate-900 sm:p-5 lg:p-8">
      <style>{profileStyles}</style>
      <div className="mx-auto max-w-7xl space-y-6">
        <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="mb-2 flex items-center gap-2 text-[0.68rem] font-bold uppercase tracking-[0.2em] text-blue-700">
              <span className="h-1.5 w-1.5 rounded-full bg-blue-500" />
              Account center
            </p>
            <h1 className="text-2xl font-semibold tracking-tight text-[#122738] sm:text-3xl">
              My Profile
            </h1>
            <p className="mt-1.5 max-w-xl text-sm leading-6 text-slate-600">
              Your details, team information, and account security — all in one place.
            </p>
          </div>

          <div className="profile-card flex items-center gap-3 rounded-2xl border border-blue-100 bg-gradient-to-br from-white to-blue-50/80 px-4 py-3 shadow-sm shadow-blue-950/[0.04]">
            <div className="relative h-12 w-12 shrink-0">
              <svg
                className="h-12 w-12 -rotate-90"
                viewBox="0 0 36 36"
                role="img"
                aria-label={`Profile ${completion}% complete`}
              >
                <path
                  d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                  fill="none"
                  stroke="#e2e8f0"
                  strokeWidth="3"
                />
                <path
                  d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                  fill="none"
                  stroke="#2563eb"
                  strokeWidth="3"
                  strokeDasharray={`${completion}, 100`}
                  strokeLinecap="round"
                />
              </svg>
              <span className="absolute inset-0 flex items-center justify-center text-xs font-bold text-[#122738]">
                {completion}%
              </span>
            </div>
            <div>
              <p className="text-[0.65rem] font-bold uppercase tracking-[0.14em] text-blue-700">Profile strength</p>
              <p className="mt-0.5 text-sm font-semibold text-[#122738]">Looking good</p>
            </div>
          </div>
        </header>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(17rem,0.8fr)_minmax(0,1.8fr)]">

          {/* Left Column */}
          <div className="min-w-0">
            <div className="profile-card overflow-hidden rounded-[1.75rem] border border-white/80 bg-white shadow-xl shadow-slate-900/[0.045]">

              {/* Avatar Section */}
              <div className="relative overflow-hidden bg-gradient-to-br from-[#102737] via-[#183b4a] to-[#2563eb] px-6 pb-7 pt-7 text-center sm:px-8">
                <div className="absolute -right-10 -top-10 h-36 w-36 rounded-full bg-blue-200/15 blur-2xl" />
                <div className="absolute -bottom-12 -left-8 h-36 w-36 rounded-full bg-cyan-200/10 blur-2xl" />
                <div className="absolute right-8 top-8 h-20 w-20 rounded-full border border-white/[0.08]" />

                <p className="relative mb-5 text-[0.62rem] font-bold uppercase tracking-[0.22em] text-blue-100/90">
                  MING LED · Member profile
                </p>

                <div className="relative inline-block" aria-busy={imageUploading}>
                  <div className="mx-auto flex h-28 w-28 items-center justify-center overflow-hidden rounded-full border-[3px] border-white/90 bg-white/10 shadow-xl shadow-slate-950/20 ring-4 ring-blue-200/20">
                    {previewImage || userData?.imageUrl ? (
                      <img src={previewImage || userData?.imageUrl} className="h-full w-full object-cover" alt="Profile" />
                    ) : (
                      <span className="text-4xl font-semibold text-white">{getInitials(userData?.name)}</span>
                    )}
                  </div>
                  <label className={`profile-button absolute bottom-0 right-0 grid h-10 w-10 place-items-center rounded-full border-2 border-[#153b49] bg-white text-blue-800 shadow-lg hover:bg-blue-50 focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-blue-500 ${imageUploading ? "cursor-wait opacity-70" : "cursor-pointer"}`}>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="sr-only"
                      disabled={imageUploading}
                      onChange={handleImageChange}
                    />
                    {imageUploading ? (
                      <LoaderCircle size={19} className="animate-spin" aria-hidden="true" />
                    ) : (
                      <Camera size={19} aria-hidden="true" />
                    )}
                    <span className="sr-only" role="status">
                      {imageUploading ? "Uploading profile photo" : "Change profile photo"}
                    </span>
                  </label>
                </div>

                <h2 className="mt-4 break-words text-xl font-semibold tracking-tight text-white">{userData?.name}</h2>
                <div className="mt-1 flex items-center justify-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-blue-300 shadow-[0_0_12px_rgba(96,165,250,0.8)]" />
                  <span className="text-sm text-blue-50/90">{userData?.jobRole || "Role not set"}</span>
                </div>
                <div className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/10 px-3 py-1.5 backdrop-blur-sm">
                  <Award size={14} className="text-blue-200" aria-hidden="true" />
                  <span className="text-xs font-semibold text-white">
                    {userData?.department || "Unassigned"} team
                  </span>
                </div>
              </div>

              {/* Quick Info */}
              <div className="space-y-2 p-4 sm:p-5">
                <QuickInfoItem icon={<Building2 size={19} />} label="Department" value={userData?.department} />
                <QuickInfoItem icon={<Briefcase size={19} />} label="Job role" value={userData?.jobRole} />
                <QuickInfoItem
                  icon={<Shield size={19} />}
                  label="Account status"
                  value={
                    <span className="inline-flex items-center gap-1.5 text-emerald-700">
                      <CheckCircle2 size={16} aria-hidden="true" />
                      Active
                    </span>
                  }
                />
              </div>

              {/* Change Password */}
              <div className="border-t border-slate-100 bg-slate-50/50 p-4 sm:p-5">
                <button
                  type="button"
                  onClick={openPasswordModal}
                  className={`${secondaryButton} profile-button w-full`}
                >
                  <Lock size={17} aria-hidden="true" />
                  Change Password
                </button>
              </div>
            </div>
          </div>

          {/* Right Column */}
          <div className="min-w-0 space-y-5">
            <div className="profile-card overflow-hidden rounded-[1.5rem] border border-white/80 bg-white shadow-lg shadow-slate-900/[0.035]">

              {/* Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-gradient-to-r from-slate-50 to-blue-50/50 px-4 py-4 sm:px-5">
                <div className="flex items-center gap-2">
                  <span className="grid h-9 w-9 place-items-center rounded-xl bg-blue-100/80 text-blue-800">
                    <User size={18} aria-hidden="true" />
                  </span>
                  <h3 className="font-semibold text-[#122738]">Personal information</h3>
                </div>
                {!isEditing ? (
                  <button
                    type="button"
                    onClick={() => setIsEditing(true)}
                    className={`${primaryButton} profile-button`}
                  >
                    <Edit3 size={16} aria-hidden="true" />
                    Edit profile
                  </button>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleUpdateUser}
                      disabled={saving}
                      className={`${primaryButton} profile-button`}
                    >
                      {saving ? (
                        <>
                          <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                          Saving…
                        </>
                      ) : (
                        <>
                          <Save size={16} aria-hidden="true" />
                          Save
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handleCancelEdit}
                      disabled={saving}
                      className={`${secondaryButton} profile-button`}
                    >
                      <X size={16} aria-hidden="true" />
                      Cancel
                    </button>
                  </div>
                )}
              </div>

              {/* Edit mode banner */}
              {isEditing && (
                <div className="flex items-center gap-2 border-b border-blue-100 bg-blue-50/70 px-4 py-3 sm:px-5">
                  <AlertCircle size={17} className="shrink-0 text-blue-700" aria-hidden="true" />
                  <p className="text-sm text-blue-950">
                    You are editing your profile. Save your changes when you are done.
                  </p>
                </div>
              )}

              {/* Form Fields */}
              <div className="space-y-5 p-4 sm:p-6">
                <InfoField
                  icon={<User size={19} />}
                  label="Full name"
                  name="name"
                  value={isEditing ? formData?.name : userData?.name}
                  isEditing={isEditing}
                  onChange={handleInputChange}
                  error={errors.name}
                  required
                />
                <InfoField
                  icon={<Mail size={19} />}
                  label={userData?.emailVerifiedAt ? "Login email" : "Username"}
                  name="username"
                  value={isEditing ? formData?.username : userData?.username}
                  isEditing={isEditing}
                  onChange={handleInputChange}
                  disabled={Boolean(userData?.emailVerifiedAt)}
                />
                <InfoField
                  icon={<Calendar size={19} />}
                  label="Age"
                  name="age"
                  value={isEditing ? formData?.age : userData?.age}
                  isEditing={isEditing}
                  onChange={handleInputChange}
                  type="number"
                  error={errors.age}
                />
                <InfoField
                  icon={<Phone size={19} />}
                  label="Phone number"
                  name="phoneNumber"
                  value={isEditing ? formData?.phoneNumber : userData?.phoneNumber}
                  isEditing={isEditing}
                  onChange={handleInputChange}
                  type="tel"
                  placeholder="Enter 10-digit phone number"
                  error={errors.phoneNumber}
                />
                <InfoField
                  icon={<MapPin size={19} />}
                  label="Address"
                  name="address"
                  value={isEditing ? formData?.address : userData?.address}
                  isEditing={isEditing}
                  onChange={handleInputChange}
                  type="textarea"
                />

                <div className="grid grid-cols-1 gap-4 border-t border-slate-200 pt-5 md:grid-cols-2">

                  {/* Department */}
                  <div className="flex min-w-0 items-start gap-3">
                    <div className="mt-1 grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-800 ring-1 ring-blue-100">
                      <Building2 size={19} aria-hidden="true" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <label htmlFor="profile-department" className="text-sm font-medium text-slate-700">Department</label>
                      {isEditing ? (
                        <select
                          id="profile-department"
                          name="department"
                          value={formData?.department || ""}
                          onChange={handleInputChange}
                          className={`${fieldClass} mt-1`}
                        >
                          <option value="">Select department</option>
                          {[...new Set([...DEPARTMENTS, formData?.department].filter(Boolean))].map((department) => (
                            <option key={department} value={department}>{department}</option>
                          ))}
                        </select>
                      ) : (
                        <p className="mt-1 font-medium text-slate-900">
                          {userData?.department || <span className="text-slate-400 italic">Not set</span>}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Job Role */}
                  <div className="flex min-w-0 items-start gap-3">
                    <div className="mt-1 grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-800 ring-1 ring-blue-100">
                      <Briefcase size={19} aria-hidden="true" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <label htmlFor="profile-job-role" className="text-sm font-medium text-slate-700">Job role</label>
                      {isEditing ? (
                        <select
                          id="profile-job-role"
                          name="jobRole"
                          value={formData?.jobRole || ""}
                          onChange={handleInputChange}
                          className={`${fieldClass} mt-1`}
                        >
                          <option value="">Select job role</option>
                          {[...new Set([...JOB_ROLES, formData?.jobRole].filter(Boolean))].map((role) => (
                            <option key={role} value={role}>{role}</option>
                          ))}
                        </select>
                      ) : (
                        <p className="mt-1 font-medium text-slate-900">
                          {userData?.jobRole || <span className="text-slate-400 italic">Not set</span>}
                        </p>
                      )}
                    </div>
                  </div>

                </div>
              </div>
            </div>

            <section
              id="profile-email-security"
              className="profile-card overflow-hidden rounded-[1.5rem] border border-white/80 bg-white shadow-lg shadow-slate-900/[0.035]"
            >
              <header className="flex items-center gap-3 border-b border-slate-100 bg-gradient-to-r from-slate-50 to-blue-50/50 px-4 py-4 sm:px-5">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-blue-100/80 text-blue-800">
                  <Shield size={18} aria-hidden="true" />
                </span>
                <div>
                  <h3 className="font-semibold text-[#122738]">Email verification</h3>
                  <p className="text-xs text-slate-500">
                    A verified email is required to change your password.
                  </p>
                </div>
              </header>

              <div className="p-4 sm:p-5">
                {userData?.emailVerifiedAt && !isEditingEmail ? (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-slate-500">Verified email address</p>
                      <p className="mt-1 break-all font-semibold text-slate-900">{userData.email}</p>
                      <p className="mt-1 inline-flex items-center gap-1 text-xs text-emerald-700">
                        <CheckCircle2 size={14} aria-hidden="true" />
                        Verified
                      </p>
                      <p className="mt-2 text-xs text-slate-600">
                        Use this email address as your username when signing in.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={startEmailChange}
                      className={`${secondaryButton} profile-button`}
                    >
                      Change email
                    </button>
                  </div>
                ) : emailOtpSent ? (
                  <form onSubmit={verifyEmailAddress} className="space-y-4">
                    <p className="text-sm text-slate-600">
                      Enter the six-digit code sent to <strong>{emailOtpEmail}</strong>.
                    </p>
                    <label htmlFor="profile-email-otp" className="block text-sm font-medium text-slate-700">
                      Verification code
                    </label>
                    <input
                      id="profile-email-otp"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      pattern="[0-9]{6}"
                      maxLength={6}
                      required
                      value={emailOtp}
                      onChange={(event) => {
                        setEmailOtp(event.target.value.replace(/\D/g, "").slice(0, 6));
                        setEmailError("");
                      }}
                      className={fieldClass}
                      aria-describedby={emailError ? "profile-email-error" : undefined}
                    />
                    {emailError && (
                      <p id="profile-email-error" role="alert" className="text-sm text-rose-700">
                        {emailError}
                      </p>
                    )}
                    <div className="flex flex-wrap gap-2">
                      <button type="submit" disabled={emailBusy} className={`${primaryButton} profile-button`}>
                        {emailBusy ? "Verifying…" : "Verify email"}
                      </button>
                      <button
                        type="button"
                        disabled={emailBusy}
                        onClick={sendEmailVerificationCode}
                        className={`${secondaryButton} profile-button`}
                      >
                        Resend code
                      </button>
                      <button
                        type="button"
                        disabled={emailBusy}
                        onClick={() => {
                          setEmailOtpSent(false);
                          setEmailOtp("");
                          setEmailOtpEmail("");
                          setEmailError("");
                        }}
                        className={`${secondaryButton} profile-button`}
                      >
                        Change address
                      </button>
                    </div>
                  </form>
                ) : (
                  <form onSubmit={sendEmailVerificationCode} className="space-y-4">
                    <p className="text-sm text-slate-600">
                      {userData?.emailVerifiedAt
                        ? "Confirm your current password and verify the new address before it replaces your existing email."
                        : "Add an email address and verify that you can receive messages there."}
                    </p>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="block min-w-0">
                        <span className="mb-1.5 block text-sm font-medium text-slate-700">
                          Email address
                        </span>
                        <input
                          type="email"
                          autoComplete="email"
                          required
                          value={emailData.email}
                          onChange={(event) => {
                            setEmailData((previous) => ({
                              ...previous,
                              email: event.target.value,
                            }));
                            setEmailError("");
                          }}
                          className={fieldClass}
                        />
                      </label>
                      <label className="block min-w-0">
                        <span className="mb-1.5 block text-sm font-medium text-slate-700">
                          Current password
                        </span>
                        <input
                          type="password"
                          autoComplete="current-password"
                          required
                          value={emailData.currentPassword}
                          onChange={(event) => {
                            setEmailData((previous) => ({
                              ...previous,
                              currentPassword: event.target.value,
                            }));
                            setEmailError("");
                          }}
                          className={fieldClass}
                        />
                      </label>
                    </div>
                    {emailError && (
                      <p role="alert" className="text-sm text-rose-700">{emailError}</p>
                    )}
                    <div className="flex flex-wrap gap-2">
                      <button type="submit" disabled={emailBusy} className={`${primaryButton} profile-button`}>
                        {emailBusy ? "Sending…" : "Send verification code"}
                      </button>
                      {userData?.emailVerifiedAt && (
                        <button
                          type="button"
                          onClick={cancelEmailChange}
                          disabled={emailBusy}
                          className={`${secondaryButton} profile-button`}
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  </form>
                )}
              </div>
            </section>

            {/* Account Info Card */}
            <div className="profile-card overflow-hidden rounded-[1.5rem] border border-white/80 bg-white shadow-lg shadow-slate-900/[0.035]">
              <div className="flex items-center gap-3 border-b border-slate-100 bg-gradient-to-r from-slate-50 to-blue-50/50 px-4 py-4 sm:px-5">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-blue-100/80 text-blue-800">
                  <Activity size={18} aria-hidden="true" />
                </span>
                <h3 className="font-semibold text-[#122738]">Account information</h3>
              </div>
              <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 sm:p-5">
                <div className="flex min-w-0 items-center gap-3 rounded-xl border border-slate-100 bg-gradient-to-br from-slate-50 to-blue-50/50 p-3">
                  <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[#122738] to-[#2563eb] text-white shadow-sm shadow-blue-950/15">
                    <Calendar size={19} aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-xs font-medium text-slate-500">Member since</p>
                    <p className="text-sm font-semibold text-slate-900">
                      {userData?.createdAt ? new Date(userData.createdAt).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" }) : "N/A"}
                    </p>
                  </div>
                </div>
                <div className="flex min-w-0 items-center gap-3 rounded-xl border border-slate-100 bg-gradient-to-br from-slate-50 to-blue-50/50 p-3">
                  <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[#122738] to-[#2563eb] text-white shadow-sm shadow-blue-950/15">
                    <Clock size={19} aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-xs font-medium text-slate-500">Last updated</p>
                    <p className="text-sm font-semibold text-slate-900">
                      {userData?.updatedAt ? new Date(userData.updatedAt).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" }) : "N/A"}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {cropSelection && (
        <ProfileImageCropDialog
          imageUrl={cropSelection.url}
          isBusy={imageUploading}
          onCancel={clearCropSelection}
          onConfirm={handleCroppedImageUpload}
        />
      )}

      {/* Password Modal */}
      {showPasswordModal && (
        <PasswordChangeModal
          emailVerified={Boolean(userData?.emailVerifiedAt)}
          email={userData?.email}
          step={passwordStep}
          passwordData={passwordData}
          setPasswordData={setPasswordData}
          passwordOtp={passwordOtp}
          setPasswordOtp={setPasswordOtp}
          passwordOtpEmail={passwordOtpEmail}
          passwordBusy={passwordBusy}
          passwordError={passwordError}
          setPasswordError={setPasswordError}
          showPasswords={showPasswords}
          setShowPasswords={setShowPasswords}
          onSubmit={handlePasswordChange}
          onRequestCode={sendPasswordVerificationCode}
          onVerifyCode={verifyPasswordCode}
          onVerifyEmail={focusEmailSection}
          onClose={() => setShowPasswordModal(false)}
          getPasswordStrength={getPasswordStrength}
        />
      )}
    </main>
  );
}

// ─── Sub Components ────────────────────────────────────────────────────────────

const ProfileImageCropDialog = ({ imageUrl, isBusy, onCancel, onConfirm }) => {
  const ref = useRef(null);
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [cropArea, setCropArea] = useState(null);

  useEffect(() => {
    const dialog = ref.current;
    const previousOverflow = document.body.style.overflow;

    dialog.showModal();
    document.body.style.overflow = "hidden";

    return () => {
      dialog.close();
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  const cancel = () => {
    if (!isBusy) onCancel();
  };

  return (
    <dialog
      ref={ref}
      aria-labelledby="profile-photo-crop-title"
      aria-describedby="profile-photo-crop-description"
      className="fixed inset-0 m-auto max-h-[90vh] w-[calc(100%_-_2rem)] max-w-lg overflow-y-auto rounded-3xl border border-white bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/60"
      onCancel={(event) => {
        event.preventDefault();
        cancel();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) cancel();
      }}
    >
      <div className="p-5 sm:p-6">
        <div className="mb-5 flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700">
              Profile photo
            </p>
            <h2 id="profile-photo-crop-title" className="mt-1 text-xl font-semibold text-[#122738]">
              Adjust your photo
            </h2>
            <p id="profile-photo-crop-description" className="mt-1 text-sm text-slate-600">
              Drag to position, then zoom until it looks right.
            </p>
          </div>
          <button
            type="button"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 disabled:opacity-50"
            aria-label="Cancel photo crop"
            disabled={isBusy}
            onClick={cancel}
          >
            <X size={19} aria-hidden="true" />
          </button>
        </div>

        <div className="relative h-72 overflow-hidden rounded-2xl bg-slate-950 sm:h-80">
          <Suspense fallback={<div className="grid h-full place-items-center text-sm text-white/80">Loading photo editor…</div>}>
            <Cropper
              image={imageUrl}
              crop={crop}
              zoom={zoom}
              aspect={1}
              cropShape="round"
              showGrid={false}
              onCropChange={setCrop}
              onZoomChange={setZoom}
              onCropComplete={(_area, areaPixels) => setCropArea(areaPixels)}
            />
          </Suspense>
        </div>

        <div className="mt-5">
          <label htmlFor="profile-photo-zoom" className="flex items-center justify-between text-sm font-medium text-slate-700">
            Zoom
            <span className="text-xs tabular-nums text-slate-500">{zoom.toFixed(1)}×</span>
          </label>
          <input
            id="profile-photo-zoom"
            type="range"
            min="1"
            max="3"
            step="0.01"
            value={zoom}
            onChange={(event) => setZoom(Number(event.target.value))}
            disabled={isBusy}
            className="mt-2 w-full accent-blue-700 disabled:opacity-50"
          />
        </div>

        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            className={`${secondaryButton} profile-button`}
            disabled={isBusy}
            onClick={cancel}
          >
            Cancel
          </button>
          <button
            type="button"
            className={`${primaryButton} profile-button`}
            disabled={isBusy || !cropArea}
            onClick={() => onConfirm(cropArea)}
          >
            {isBusy ? (
              <>
                <LoaderCircle size={17} className="animate-spin" aria-hidden="true" />
                Saving photo…
              </>
            ) : (
              <>
                <Camera size={17} aria-hidden="true" />
                Use this photo
              </>
            )}
          </button>
        </div>
      </div>
    </dialog>
  );
};

const QuickInfoItem = ({ icon, label, value }) => (
  <div className="flex items-center gap-3 rounded-xl border border-transparent px-2 py-2 transition-colors hover:border-blue-100 hover:bg-blue-50/60">
    <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-800 ring-1 ring-blue-100">
      {icon}
    </div>
    <div className="min-w-0 flex-1">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className="truncate font-medium text-slate-900">{value || "Not set"}</p>
    </div>
  </div>
);

const InfoField = ({
  icon,
  label,
  name,
  type = "text",
  value,
  isEditing,
  onChange,
  disabled = false,
  placeholder,
  error,
  required,
}) => (
  <div className="flex min-w-0 items-start gap-3">
    <div className="mt-1 grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-800 ring-1 ring-blue-100">
      {icon}
    </div>
    <div className="min-w-0 flex-1">
      {isEditing && !disabled ? (
        <label
          htmlFor={`profile-${name}`}
          className="flex items-center gap-1 text-sm font-medium text-slate-700"
        >
          {label}
          {required && <span className="text-rose-700">*</span>}
        </label>
      ) : (
        <p className="text-sm font-medium text-slate-700">{label}</p>
      )}
      {isEditing && !disabled ? (
        <>
          {type === "textarea" ? (
            <textarea
              id={`profile-${name}`}
              name={name}
              value={value ?? ""}
              onChange={onChange}
              placeholder={placeholder}
              rows={2}
              required={required}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? `profile-${name}-error` : undefined}
              className={`${fieldClass} mt-1 resize-y ${
                error ? "border-rose-500 focus:border-rose-600 focus:ring-rose-100" : ""
              }`}
            />
          ) : (
            <input
              id={`profile-${name}`}
              name={name}
              type={type}
              value={value ?? ""}
              onChange={onChange}
              placeholder={placeholder}
              required={required}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? `profile-${name}-error` : undefined}
              className={`${fieldClass} mt-1 ${
                error ? "border-rose-500 focus:border-rose-600 focus:ring-rose-100" : ""
              }`}
            />
          )}
          {error && (
            <p
              id={`profile-${name}-error`}
              role="alert"
              className="mt-1 flex items-center gap-1 text-xs text-rose-700"
            >
              <AlertCircle size={13} aria-hidden="true" />
              {error}
            </p>
          )}
        </>
      ) : (
        <p className="mt-1 break-words font-medium text-slate-900">
          {value || <span className="text-slate-400 italic">Not set</span>}
        </p>
      )}
    </div>
  </div>
);

const PasswordChangeModal = ({
  emailVerified,
  email,
  step,
  passwordData,
  setPasswordData,
  passwordOtp,
  setPasswordOtp,
  passwordOtpEmail,
  passwordBusy,
  passwordError,
  setPasswordError,
  showPasswords,
  setShowPasswords,
  onClose,
  onRequestCode,
  onVerifyCode,
  onSubmit,
  onVerifyEmail,
  getPasswordStrength,
}) => {
  const ref = useRef(null);
  const strength = getPasswordStrength(passwordData.newPassword);
  const passwordsMatch =
    passwordData.newPassword &&
    passwordData.confirmPassword &&
    passwordData.newPassword === passwordData.confirmPassword;

  useEffect(() => {
    const dialog = ref.current;
    const previousOverflow = document.body.style.overflow;

    dialog.showModal();
    document.body.style.overflow = "hidden";

    return () => {
      dialog.close();
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby="profile-password-title"
      aria-describedby="profile-password-description"
      onCancel={(event) => {
        event.preventDefault();
        if (!passwordBusy) onClose();
      }}
      onClick={(event) => {
        if (!passwordBusy && event.target === event.currentTarget) onClose();
      }}
      className="fixed inset-0 m-auto max-h-[92dvh] w-[calc(100%_-_1.5rem)]
        max-w-lg overflow-y-auto overscroll-contain rounded-2xl border-0
        bg-white p-0 text-slate-900 shadow-2xl"
    >
      <header className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-800 ring-1 ring-blue-100">
            <Lock size={20} aria-hidden="true" />
          </span>
          <div>
            <h2 id="profile-password-title" className="text-lg font-semibold text-[#122738]">
              Change password
            </h2>
            <p id="profile-password-description" className="text-xs text-slate-500">
              Verify your account before setting a new password.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close password dialog"
          disabled={passwordBusy}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-slate-600 hover:bg-blue-50 hover:text-blue-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 disabled:opacity-50"
        >
          <X size={19} aria-hidden="true" />
        </button>
      </header>

      {!emailVerified ? (
        <div className="space-y-4 p-5">
          <p role="status" className="text-sm text-slate-700">
            Verify an email address on your profile before changing your password.
          </p>
          <button type="button" onClick={onVerifyEmail} className={primaryButton}>
            <Mail size={16} aria-hidden="true" />
            Verify email address
          </button>
        </div>
      ) : (
        <div className="space-y-4 p-5">
          <ol aria-label="Password change steps" className="grid grid-cols-3 gap-2">
            {[
              ["current", "Password"],
              ["otp", "Email code"],
              ["new", "New password"],
            ].map(([stepId, label], index) => {
              const active =
                step === stepId ||
                (step === "otp" && stepId === "current") ||
                (step === "new" && index < 2);

              return (
                <li
                  key={stepId}
                  aria-current={step === stepId ? "step" : undefined}
                  className={`rounded-full px-2 py-1.5 text-center text-xs font-semibold ${
                    active
                      ? "bg-gradient-to-r from-[#122738] to-[#2563eb] text-white"
                      : "bg-slate-100 text-slate-500"
                  }`}
                >
                  {index + 1}. {label}
                </li>
              );
            })}
          </ol>

          {passwordError && (
            <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">
              {passwordError}
            </p>
          )}

          {step === "current" && (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                onRequestCode();
              }}
              className="space-y-4"
            >
              <p className="text-sm text-slate-600">
                We'll send a one-time code to <strong>{email}</strong> after confirming your current password.
              </p>
              <PasswordInput
                field="current"
                label="Current password"
                value={passwordData.currentPassword}
                visible={showPasswords.current}
                onChange={(value) => {
                  setPasswordData((previous) => ({ ...previous, currentPassword: value }))
                  setPasswordError("");
                }}
                onToggle={() =>
                  setShowPasswords((previous) => ({ ...previous, current: !previous.current }))
                }
              />
              <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={passwordBusy}
                  className={secondaryButton}
                >
                  Cancel
                </button>
                <button type="submit" disabled={passwordBusy} className={primaryButton}>
                  {passwordBusy ? "Sending…" : "Send email code"}
                </button>
              </div>
            </form>
          )}

          {step === "otp" && (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                onVerifyCode();
              }}
              className="space-y-4"
            >
              <p className="text-sm text-slate-600">
                Enter the six-digit code sent to <strong>{passwordOtpEmail}</strong>. It expires in 10 minutes.
              </p>
              <label htmlFor="password-change-otp" className="block text-sm font-medium text-slate-700">
                Verification code
              </label>
              <input
                id="password-change-otp"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                required
                value={passwordOtp}
                onChange={(event) =>
                  setPasswordOtp(event.target.value.replace(/\D/g, "").slice(0, 6))
                }
                className={fieldClass}
              />
              <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={onRequestCode}
                  disabled={passwordBusy}
                  className={secondaryButton}
                >
                  Resend code
                </button>
                <button type="submit" disabled={passwordBusy} className={primaryButton}>
                  {passwordBusy ? "Verifying…" : "Verify code"}
                </button>
              </div>
            </form>
          )}

          {step === "new" && (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                onSubmit();
              }}
              className="space-y-4"
            >
              <PasswordInput
                field="new"
                label="New password"
                value={passwordData.newPassword}
                visible={showPasswords.new}
                autoComplete="new-password"
                onChange={(value) => {
                  setPasswordData((previous) => ({ ...previous, newPassword: value }))
                  setPasswordError("");
                }}
                onToggle={() =>
                  setShowPasswords((previous) => ({ ...previous, new: !previous.new }))
                }
              />
              {passwordData.newPassword && (
                <div aria-label={`Password strength: ${strength.label}`}>
                  <div className="mb-1 flex gap-1">
                    {[1, 2, 3, 4].map((item) => (
                      <div
                        key={item}
                        className={`h-1 flex-1 rounded-full ${
                          item <= strength.score ? strength.color : "bg-slate-200"
                        }`}
                      />
                    ))}
                  </div>
                  <p className="text-xs text-slate-500">
                    Strength: <span className="font-medium text-slate-700">{strength.label}</span>
                  </p>
                </div>
              )}
              <PasswordInput
                field="confirm"
                label="Confirm new password"
                value={passwordData.confirmPassword}
                visible={showPasswords.confirm}
                autoComplete="new-password"
                onChange={(value) => {
                  setPasswordData((previous) => ({ ...previous, confirmPassword: value }))
                  setPasswordError("");
                }}
                onToggle={() =>
                  setShowPasswords((previous) => ({ ...previous, confirm: !previous.confirm }))
                }
              />
              {passwordData.confirmPassword && (
                <p
                  className={`flex items-center gap-1 text-xs ${
                    passwordsMatch ? "text-emerald-700" : "text-rose-700"
                  }`}
                >
                  {passwordsMatch ? (
                    <CheckCircle2 size={13} aria-hidden="true" />
                  ) : (
                    <AlertCircle size={13} aria-hidden="true" />
                  )}
                  {passwordsMatch ? "Passwords match" : "Passwords do not match"}
                </p>
              )}
              <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={passwordBusy}
                  className={secondaryButton}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    passwordBusy ||
                    !passwordsMatch ||
                    passwordData.newPassword.length < 8 ||
                    passwordData.newPassword.length > 128
                  }
                  className={primaryButton}
                >
                  {passwordBusy ? "Updating…" : "Update password"}
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </dialog>
  );
};

function PasswordInput({
  field,
  label,
  value,
  visible,
  autoComplete = "current-password",
  onChange,
  onToggle,
}) {
  const inputId = `password-change-${field}`;

  return (
    <div>
      <label htmlFor={inputId} className="block text-sm font-medium text-slate-700">
        {label}
      </label>
      <span className="relative mt-1.5 block">
        <input
          id={inputId}
          type={visible ? "text" : "password"}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          autoComplete={autoComplete}
          minLength={field === "new" || field === "confirm" ? 8 : undefined}
          maxLength={field === "current" ? undefined : 128}
          required
          className={`${fieldClass} pr-12`}
        />
        <button
          type="button"
          onClick={onToggle}
          aria-label={`${visible ? "Hide" : "Show"} ${label.toLowerCase()}`}
          className="absolute right-1 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800"
        >
          {visible ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
        </button>
      </span>
    </div>
  );
}

const ProfileSkeleton = () => (
  <main className="ming-profile relative isolate min-h-full overflow-hidden bg-[#f4f8fc] p-3 sm:p-5 lg:p-8">
    <style>{profileStyles}</style>
    <div className="relative z-10 mx-auto max-w-7xl space-y-5">
      <div>
        <div className="mb-2 h-8 w-40 animate-pulse rounded-lg bg-slate-200 motion-reduce:animate-none" />
        <div className="h-4 w-64 max-w-full animate-pulse rounded-lg bg-slate-200 motion-reduce:animate-none" />
      </div>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(17rem,0.8fr)_minmax(0,1.8fr)]">
        <div className="profile-card overflow-hidden rounded-[1.75rem] border border-white/80 bg-white p-5 shadow-lg shadow-slate-900/[0.035]">
          <div className="mx-auto h-28 w-28 animate-pulse rounded-full bg-slate-200 motion-reduce:animate-none" />
          <div className="mx-auto mt-4 h-6 w-40 animate-pulse rounded-lg bg-slate-200 motion-reduce:animate-none" />
          <div className="mx-auto mt-2 h-4 w-28 animate-pulse rounded-lg bg-slate-200 motion-reduce:animate-none" />
          <div className="mt-6 space-y-3">
            {[1, 2, 3].map((item) => (
              <div key={item} className="h-12 animate-pulse rounded-xl bg-slate-100 motion-reduce:animate-none" />
            ))}
          </div>
        </div>
        <div className="profile-card rounded-[1.5rem] border border-white/80 bg-white p-5 shadow-lg shadow-slate-900/[0.035]">
          {[1, 2, 3, 4, 5].map((item) => (
            <div key={item} className="mb-4">
              <div className="mb-2 h-4 w-24 animate-pulse rounded-lg bg-slate-200 motion-reduce:animate-none" />
              <div className="h-11 w-full animate-pulse rounded-xl bg-slate-100 motion-reduce:animate-none" />
            </div>
          ))}
        </div>
      </div>
    </div>
  </main>
);