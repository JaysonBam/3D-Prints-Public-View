import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import JsBarcode from 'jsbarcode';
import {
  Alert,
  Box,
  Button,
  Card,
  Chip,
  CircularProgress,
  Container,
  Dialog,
  DialogContent,
  DialogTitle,
  IconButton,
  Stack,
  Typography,
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import Inventory2OutlinedIcon from '@mui/icons-material/Inventory2Outlined';
import QrCodeScannerOutlinedIcon from '@mui/icons-material/QrCodeScannerOutlined';
import { supabase } from '../lib/supabaseClient';

type ProjectState =
  | 'INTAKE'
  | 'REVIEW'
  | 'QUOTE'
  | 'AWAITING_PAYMENT'
  | 'READY_FOR_PRINTING'
  | 'IN_PRODUCTION'
  | 'READY_FOR_COLLECTION'
  | 'PARTIALLY_COLLECTED'
  | 'CLOSED'
  | 'CANCELLED';

type PublicPartDto = {
  part_id: string;
  part_number: number;
  part_name: string;
  print_status: string;
  print_status_label: string;
  thumbnail_url: string | null;
  printer_name: string | null;
  primary_material: string | null;
  primary_brand: string | null;
  primary_estimated_weight: number | null;
  secondary_material: string | null;
  secondary_brand: string | null;
  secondary_estimated_weight: number | null;
  primary_cost: number;
  secondary_cost: number;
  total_cost: number;
};

type PublicProjectDto = {
  project_code: string;
  collection_code: string | null;
  state: string;
  state_label: string;
  state_description: string;
  created_at: string;
  course: string | null;
  lecturer: string | null;
  cost_total: number;
  currency: string;
  payment: {
    needs_payment: boolean;
    payment_state_label: string;
    receipt_number: string | null;
    module_paid: boolean | null;
    override_applied: boolean | null;
  };
  part_summary: {
    total_parts: number;
    completed_parts: number;
    printing_parts: number;
    queued_parts: number;
  };
  parts: PublicPartDto[];
};

type StatusTone = {
  label: string;
  description: string;
  color: string;
  background: string;
  border: string;
};

const stateTone: Record<ProjectState, StatusTone> = {
  INTAKE: {
    label: 'Submitted',
    description: 'Your request has been received.',
    color: '#475569',
    background: '#f8fafc',
    border: '#cbd5e1',
  },
  REVIEW: {
    label: 'Under review',
    description: 'MISC is checking files, material choices, and print details.',
    color: '#1d4ed8',
    background: '#eff6ff',
    border: '#bfdbfe',
  },
  QUOTE: {
    label: 'Quote in progress',
    description: 'MISC is finalizing your quote for confirmation.',
    color: '#92400e',
    background: '#fffbeb',
    border: '#fde68a',
  },
  AWAITING_PAYMENT: {
    label: 'Awaiting payment',
    description: 'Quote confirmation is complete and payment is pending before production starts.',
    color: '#92400e',
    background: '#fffbeb',
    border: '#fde68a',
  },
  READY_FOR_PRINTING: {
    label: 'Production scheduled',
    description: 'Quote confirmation is complete and this project is waiting for a machine slot.',
    color: '#0f766e',
    background: '#f0fdfa',
    border: '#99f6e4',
  },
  IN_PRODUCTION: {
    label: 'In production',
    description: 'Your parts are in the print queue or currently printing.',
    color: '#0f766e',
    background: '#f0fdfa',
    border: '#99f6e4',
  },
  READY_FOR_COLLECTION: {
    label: 'Collection available',
    description: 'Your project can now be collected at the MISC front desk.',
    color: '#166534',
    background: '#f0fdf4',
    border: '#bbf7d0',
  },
  PARTIALLY_COLLECTED: {
    label: 'Partially collected',
    description: 'Some parts have already been collected.',
    color: '#6d28d9',
    background: '#f5f3ff',
    border: '#ddd6fe',
  },
  CLOSED: {
    label: 'Complete',
    description: 'This project has been collected and closed.',
    color: '#365314',
    background: '#f7fee7',
    border: '#d9f99d',
  },
  CANCELLED: {
    label: 'Cancelled',
    description: 'This record has been cancelled by MISC.',
    color: '#4b5563',
    background: '#f9fafb',
    border: '#d1d5db',
  },
};

const printTone: Record<string, StatusTone> = {
  REVIEWING: {
    label: 'Reviewing',
    description: 'Files are being reviewed',
    color: '#1d4ed8',
    background: '#eff6ff',
    border: '#bfdbfe',
  },
  VERIFIED: {
    label: 'Verified',
    description: 'Approved and awaiting production release',
    color: '#7c3aed',
    background: '#f5f3ff',
    border: '#ddd6fe',
  },
  QUEUED: {
    label: 'Queued',
    description: 'Waiting for production',
    color: '#475569',
    background: '#f8fafc',
    border: '#cbd5e1',
  },
  PRINTING: {
    label: 'Printing',
    description: 'Currently in progress',
    color: '#0f766e',
    background: '#f0fdfa',
    border: '#99f6e4',
  },
  PRINTED: {
    label: 'Printed',
    description: 'Print completed',
    color: '#166534',
    background: '#f0fdf4',
    border: '#bbf7d0',
  },
};

function getProjectTone(state: string, stateLabel?: string, stateDescription?: string): StatusTone {
  const fallbackTone = stateTone[state as ProjectState];
  if (fallbackTone) return fallbackTone;

  return {
    label: stateLabel || state,
    description: stateDescription || `Current status: ${state}`,
    color: '#475569',
    background: '#f8fafc',
    border: '#cbd5e1',
  };
}

function getPrintTone(projectState: string, status: string, statusLabel?: string): StatusTone {
  if (projectState === 'INTAKE' || projectState === 'REVIEW') {
    return printTone.REVIEWING;
  }

  if (projectState === 'QUOTE' || projectState === 'AWAITING_PAYMENT' || projectState === 'READY_FOR_PRINTING') {
    return printTone.VERIFIED;
  }

  const normalizedLabel = (statusLabel || '').trim().toUpperCase();
  if (normalizedLabel === 'QUEUED') return printTone.QUEUED;
  if (normalizedLabel === 'PRINTING') return printTone.PRINTING;
  if (normalizedLabel === 'PRINTED') return printTone.PRINTED;

  if (status === 'PRINTING') return printTone.PRINTING;
  if (status === 'PRINTED' || status === 'POST_PROCESSING' || status === 'COLLECTED') return printTone.PRINTED;
  return printTone.QUEUED;
}

function getPartCost(part: PublicPartDto) {
  return Number(part.total_cost || 0);
}

function getProjectCost(project: PublicProjectDto) {
  return Number(project.cost_total || 0);
}

function formatMoney(value: number, currency = 'ZAR') {
  const symbol = currency === 'ZAR' ? 'R' : currency;
  return `${symbol} ${value.toFixed(2)}`;
}

function formatDate(value?: string) {
  if (!value) return 'Date unavailable';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Date unavailable';

  return new Intl.DateTimeFormat('en-ZA', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

function getPrintedPartsSentence(completedParts: number, totalParts: number) {
  if (totalParts === 0) return 'No parts have been added to this project yet.';
  const verb = completedParts === 1 ? 'has' : 'have';
  return `${completedParts} of ${totalParts} part${totalParts === 1 ? '' : 's'} ${verb} reached a completed stage.`;
}

function getPaymentSentence(project: PublicProjectDto) {
  const costText = `The estimated project cost is ${formatMoney(getProjectCost(project), project.currency)}.`;
  const payment = project.payment;
  const label = payment.payment_state_label;

  if (label === 'NOT_REQUIRED') {
    return `${costText} No payment is required for this project.`;
  }

  if (label === 'RECEIPT_RECORDED') {
    return `${costText} Payment has been recorded under receipt ${payment.receipt_number || 'N/A'}.`;
  }

  if (label === 'MODULE_OR_LECTURER_PAID') {
    return `${costText} Payment is covered by the module or lecturer.`;
  }

  if (label === 'OVERRIDE_APPROVED') {
    return `${costText} Payment is required and a receipt still needs to be recorded.`;
  }

  return `${costText} Payment is required and a receipt still needs to be recorded.`;
}

function SectionCard({ children }: { children: ReactNode }) {
  return (
    <Card
      elevation={0}
      sx={{
        border: '1px solid',
        borderColor: 'divider',
        borderRadius: 2,
        backgroundColor: 'background.paper',
        minWidth: 0,
      }}
    >
      {children}
    </Card>
  );
}

export default function PublicProjectView() {
  const { projectId } = useParams();
  const [project, setProject] = useState<PublicProjectDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [barcodeDialogOpen, setBarcodeDialogOpen] = useState(false);
  const [barcodeMarkup, setBarcodeMarkup] = useState('');

  useEffect(() => {
    if (!projectId) {
      setError('No valid project found.');
      setLoading(false);
      return;
    }

    const fetchPublicProject = async () => {
      setLoading(true);
      setError('');

      try {
        const { data, error: rpcError } = await supabase.rpc('get_public_project_status', {
          project_code: projectId,
        });

        if (rpcError) throw rpcError;

        const payload = Array.isArray(data) ? data[0] : data;
        if (!payload || !payload.project_code) {
          setError('No valid project found.');
          setProject(null);
          return;
        }

        setProject(payload as PublicProjectDto);
      } catch (err) {
        console.error('Error fetching public project view:', err);
        setError('No valid project found.');
        setProject(null);
      } finally {
        setLoading(false);
      }
    };

    fetchPublicProject();
  }, [projectId]);

  const activeProject = useMemo(() => project, [project]);
  const collectionCode = activeProject?.collection_code || activeProject?.project_code || '';
  const codeLabel = activeProject?.collection_code ? 'Collection code' : 'Project code';

  useEffect(() => {
    if (!barcodeDialogOpen || !collectionCode) {
      setBarcodeMarkup('');
      return;
    }

    const barcodeElement = document.createElementNS('http://www.w3.org/2000/svg', 'svg');

    JsBarcode(barcodeElement, collectionCode, {
      format: 'CODE128',
      displayValue: true,
      width: 2,
      height: 96,
      margin: 16,
      fontSize: 18,
      fontOptions: 'bold',
      lineColor: '#111827',
      background: '#ffffff',
    });

    setBarcodeMarkup(barcodeElement.outerHTML);
  }, [barcodeDialogOpen, collectionCode]);

  if (loading) {
    return (
      <Box className="public-view-shell" display="flex" alignItems="center" justifyContent="center">
        <Stack alignItems="center" spacing={2}>
          <CircularProgress size={34} thickness={4} />
          <Typography color="text.secondary">Loading printing status...</Typography>
        </Stack>
      </Box>
    );
  }

  if (error || !activeProject) {
    return (
      <Box className="public-view-shell" display="flex" alignItems="center" justifyContent="center">
        <Alert severity="error" variant="outlined">
          {error || 'No valid project found.'}
        </Alert>
      </Box>
    );
  }

  const activeTone = getProjectTone(activeProject.state, activeProject.state_label, activeProject.state_description);
  const activeCost = getProjectCost(activeProject);
  const needsAction =
    activeProject.state === 'QUOTE' ||
    activeProject.state === 'AWAITING_PAYMENT' ||
    activeProject.state === 'READY_FOR_PRINTING';
  const readyForCollection =
    activeProject.state === 'READY_FOR_COLLECTION' || activeProject.state === 'PARTIALLY_COLLECTED';
  const paymentOutstanding =
    activeProject.payment.needs_payment &&
    (activeProject.payment.payment_state_label === 'PAYMENT_REQUIRED' ||
      activeProject.payment.payment_state_label === 'OVERRIDE_APPROVED');
  const needsActionSeverity = paymentOutstanding ? 'warning' : 'info';
  const needsActionMessage =
    paymentOutstanding
      ? 'Please settle payment to be able to continue.'
      : activeProject.state === 'AWAITING_PAYMENT'
      ? 'Your quote is approved. Payment is already handled, and production scheduling is in progress.'
      : activeProject.state === 'READY_FOR_PRINTING'
      ? 'Your quote is approved. The project is in line for production scheduling.'
      : 'MISC is still finalizing quote confirmation details for this project.';

  return (
    <Box className="public-view-shell">
      <Container maxWidth="xl" sx={{ py: { xs: 2, md: 4 } }}>
        <Box
          component="header"
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 1fr) 420px' },
            gap: 3,
            alignItems: 'start',
            width: '100%',
            minWidth: 0,
            mb: { xs: 3, md: 4 },
          }}
        >
          <Box sx={{ minWidth: 0, width: '100%' }}>
            <Typography color="text.secondary" fontWeight={800} letterSpacing={0.4} sx={{ mb: 1.25 }}>
              MISC PRINTING STATUS
            </Typography>
            <Typography
              variant="h3"
              component="h1"
              sx={{
                maxWidth: 860,
                fontSize: { xs: '2.2rem', sm: '2.8rem', md: '3.3rem' },
                overflowWrap: 'anywhere',
              }}
            >
              Project {activeProject.project_code}
            </Typography>
          </Box>

          <Box sx={{ minWidth: 0 }}>
            <SectionCard>
              <Box sx={{ p: 2.5 }}>
                <Typography variant="caption" color="text.secondary" fontWeight={700}>
                  PROJECT OVERVIEW
                </Typography>
                <Typography fontWeight={900} sx={{ mt: 1 }}>
                  {activeTone.label}
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                  Submitted on {formatDate(activeProject.created_at)}
                </Typography>
                {(activeProject.course || activeProject.lecturer) && (
                  <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                    {activeProject.course || activeProject.lecturer}
                  </Typography>
                )}
              </Box>
            </SectionCard>
          </Box>
        </Box>

        <Stack spacing={3} sx={{ minWidth: 0 }}>
          {(needsAction || readyForCollection) && (
            <Alert
              severity={needsAction ? needsActionSeverity : 'success'}
              variant="outlined"
              sx={{
                borderRadius: 2,
                backgroundColor: needsAction
                  ? paymentOutstanding
                    ? '#fffbeb'
                    : '#eff6ff'
                  : '#f0fdf4',
              }}
            >
              {needsAction
                ? needsActionMessage
                : 'This project is ready for collection. Please proceed to the MISC front desk with your project code.'}
            </Alert>
          )}

          <SectionCard>
            <Box sx={{ p: { xs: 2, md: 3 } }}>
              <Stack spacing={2}>
                <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
                  <Chip label={activeTone.label} sx={{ color: activeTone.color, backgroundColor: activeTone.background }} />
                  {paymentOutstanding && <Chip label="Payment required" variant="outlined" />}
                </Stack>

                <Box sx={{ maxWidth: 1040 }}>
                  <Typography variant="h5" component="h2" sx={{ mb: 1.5 }}>
                    Project {activeProject.project_code} is currently {activeTone.label.toLowerCase()}.
                  </Typography>
                  <Typography color="text.secondary" sx={{ fontSize: '1.04rem', lineHeight: 1.7 }}>
                    {activeProject.state_description} {getPrintedPartsSentence(activeProject.part_summary.completed_parts, activeProject.part_summary.total_parts)}
                  </Typography>
                  <Typography color="text.secondary" sx={{ mt: 1, fontSize: '1.04rem', lineHeight: 1.7 }}>
                    {getPaymentSentence(activeProject)}
                  </Typography>
                </Box>

                <Box
                  sx={{
                    display: 'inline-flex',
                    alignSelf: 'flex-start',
                    alignItems: { xs: 'center', sm: 'baseline' },
                    flexWrap: 'wrap',
                    gap: 1,
                    px: 1.5,
                    py: 1,
                    border: '1px solid',
                    borderColor: 'divider',
                    borderRadius: 1.5,
                    backgroundColor: '#f8fafc',
                  }}
                >
                  <Typography variant="caption" color="text.secondary" fontWeight={800}>
                    {codeLabel}
                  </Typography>
                  <Typography fontWeight={900}>{collectionCode}</Typography>
                  <Button
                    size="small"
                    variant="contained"
                    startIcon={<QrCodeScannerOutlinedIcon />}
                    onClick={() => setBarcodeDialogOpen(true)}
                    sx={{
                      ml: { xs: 0, sm: 0.5 },
                      minHeight: 36,
                      fontWeight: 900,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    Show barcode
                  </Button>
                </Box>
              </Stack>
            </Box>
          </SectionCard>

          <SectionCard>
            <Box sx={{ p: { xs: 2, md: 3 } }}>
              <Stack direction="row" justifyContent="space-between" alignItems="baseline" spacing={2} sx={{ mb: 2 }}>
                <Box>
                  <Typography variant="h5" component="h2">
                    Parts
                  </Typography>
                  <Typography color="text.secondary">
                    {activeProject.part_summary.total_parts} item{activeProject.part_summary.total_parts === 1 ? '' : 's'} in this project
                  </Typography>
                </Box>
                <Typography variant="h6" color="primary.main">
                  {formatMoney(activeCost, activeProject.currency)}
                </Typography>
              </Stack>

              {activeProject.parts.length === 0 ? (
                <Box sx={{ py: 5, textAlign: 'center', border: '1px dashed', borderColor: 'divider', borderRadius: 2 }}>
                  <Typography fontWeight={800}>No parts have been added yet.</Typography>
                  <Typography color="text.secondary">Once review is complete, parts will appear here.</Typography>
                </Box>
              ) : (
                <Stack spacing={1.5}>
                  {activeProject.parts.map((part) => (
                    <PartRow
                      key={part.part_id}
                      part={part}
                      currency={activeProject.currency}
                      projectState={activeProject.state}
                    />
                  ))}
                </Stack>
              )}
            </Box>
          </SectionCard>
        </Stack>
      </Container>

      <Dialog
        open={barcodeDialogOpen}
        onClose={() => setBarcodeDialogOpen(false)}
        fullWidth
        maxWidth="xs"
        PaperProps={{
          sx: {
            borderRadius: 2,
            m: 2,
          },
        }}
      >
        <DialogTitle sx={{ pr: 6 }}>
          Collection barcode
          <IconButton
            aria-label="Close barcode"
            onClick={() => setBarcodeDialogOpen(false)}
            sx={{ position: 'absolute', right: 12, top: 10 }}
          >
            <CloseIcon />
          </IconButton>
        </DialogTitle>
        <DialogContent>
          <Stack spacing={2} alignItems="center" sx={{ pb: 1 }}>
            <Box
              sx={{
                width: '100%',
                overflowX: 'auto',
                border: '1px solid',
                borderColor: 'divider',
                borderRadius: 1.5,
                backgroundColor: '#ffffff',
                p: 1,
                textAlign: 'center',
              }}
            >
              <Box
                aria-label={`Barcode for collection code ${collectionCode}`}
                sx={{ width: '100%', maxWidth: 320, mx: 'auto', '& svg': { display: 'block', width: '100%', height: 'auto' } }}
                dangerouslySetInnerHTML={{ __html: barcodeMarkup }}
              />
            </Box>
            <Typography variant="body2" color="text.secondary" textAlign="center">
              Present this barcode at the MISC front desk so it can be scanned from your phone.
            </Typography>
          </Stack>
        </DialogContent>
      </Dialog>
    </Box>
  );
}

function PartRow({
  part,
  currency,
  projectState,
}: {
  part: PublicPartDto;
  currency: string;
  projectState: string;
}) {
  const tone = getPrintTone(projectState, part.print_status, part.print_status_label);
  const materials = [
    part.primary_material
      ? `${part.primary_material}${part.primary_brand ? ` (${part.primary_brand})` : ''}: ${part.primary_estimated_weight || 0}g`
      : 'Material not listed',
    part.secondary_material
      ? `${part.secondary_material}${part.secondary_brand ? ` (${part.secondary_brand})` : ''}: ${part.secondary_estimated_weight || 0}g`
      : '',
  ].filter(Boolean);

  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: { xs: '56px 1fr', sm: '64px minmax(0, 1fr) auto' },
        gap: 1.5,
        alignItems: 'center',
        border: '1px solid',
        borderColor: 'divider',
        borderRadius: 1.5,
        p: 1.25,
      }}
    >
      <Box
        sx={{
          width: { xs: 56, sm: 64 },
          height: { xs: 56, sm: 64 },
          borderRadius: 1.25,
          overflow: 'hidden',
          backgroundColor: '#eef2f7',
          display: 'grid',
          placeItems: 'center',
        }}
      >
        {part.thumbnail_url ? (
          <Box
            component="img"
            src={part.thumbnail_url}
            alt={`${part.part_name} thumbnail`}
            sx={{ width: '100%', height: '100%', objectFit: 'cover' }}
          />
        ) : (
          <Inventory2OutlinedIcon sx={{ color: 'text.disabled' }} />
        )}
      </Box>

      <Box sx={{ minWidth: 0 }}>
        <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 0.5 }}>
          <Typography fontWeight={900} noWrap>
            {part.part_name}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            #{part.part_number}
          </Typography>
        </Stack>
        <Typography variant="body2" color="text.secondary" noWrap>
          {materials.join(' | ')}
        </Typography>
        {part.printer_name && (
          <Typography variant="caption" color="text.secondary">
            Printer: {part.printer_name}
          </Typography>
        )}
      </Box>

      <Stack
        direction={{ xs: 'row', sm: 'column' }}
        spacing={1}
        alignItems={{ xs: 'center', sm: 'flex-end' }}
        justifyContent="space-between"
        sx={{ gridColumn: { xs: '1 / -1', sm: 'auto' } }}
      >
        <Typography fontWeight={900}>{formatMoney(getPartCost(part), currency)}</Typography>
        <Chip
          size="small"
          label={tone.label}
          sx={{
            color: tone.color,
            backgroundColor: tone.background,
            border: `1px solid ${tone.border}`,
            fontWeight: 800,
          }}
        />
      </Stack>
    </Box>
  );
}
