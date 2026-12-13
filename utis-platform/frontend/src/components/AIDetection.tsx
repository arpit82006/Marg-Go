import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AI_DETECTION_CATEGORIES, URBAN_OBSERVATIONS } from '../data/mockData';
import { useApp } from '../context/AppContext';
import { apiClient, IS_STATIC_PRODUCTION_MODE } from '../services/apiClient';
import {
  Activity,
  Zap,
  ShieldAlert,
  AlertOctagon,
  Layers,
  Sparkles,
  Camera,
  Upload,
  MapPin,
  X,
  CheckCircle2,
  AlertTriangle,
  Loader2
} from 'lucide-react';
import { AIDetectionCategory, UrbanObservation, VisionInferResponse } from '../types';

interface AIDetectionProps {
  observations?: UrbanObservation[];
  onSelectCategory?: (type: string) => void;
  activeCategory?: string;
}

const CORRIDOR_PRESETS = [
  { id: 'shivajinagar', label: 'Shivaji Nagar Corridor (18.5314, 73.8446)', lat: 18.5314, lng: 73.8446 },
  { id: 'sancheti', label: 'Sancheti Chowk / FC Rd (18.5280, 73.8510)', lat: 18.5280, lng: 73.8510 },
  { id: 'deccan', label: 'Deccan Gymkhana / JM Rd (18.5167, 73.8415)', lat: 18.5167, lng: 73.8415 },
  { id: 'swargate', label: 'Swargate Hub Approach (18.5018, 73.8580)', lat: 18.5018, lng: 73.8580 },
  { id: 'punestation', label: 'Pune Station / Bund Garden (18.5284, 73.8744)', lat: 18.5284, lng: 73.8744 }
];

const iconMap: Record<string, React.ComponentType<{ size?: number; style?: React.CSSProperties }>> = {
  Activity,
  Zap,
  ShieldAlert,
  AlertOctagon,
  Layers
};

export const AIDetection: React.FC<AIDetectionProps> = ({
  observations,
  onSelectCategory,
  activeCategory
}) => {
  const { observations: contextObservations, addObservations } = useApp();
  const activeObservations = observations ?? (contextObservations.length > 0 ? contextObservations : URBAN_OBSERVATIONS);

  const [isScanOpen, setIsScanOpen] = useState<boolean>(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [selectedCorridorId, setSelectedCorridorId] = useState<string>(CORRIDOR_PRESETS[0].id);
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanResult, setScanResult] = useState<VisionInferResponse | null>(null);
  const [hasPlotted, setHasPlotted] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl(null);
      return;
    }
    const objectUrl = URL.createObjectURL(selectedFile);
    setPreviewUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [selectedFile]);

  const handleOpenScanner = () => {
    setScanError(null);
    setIsScanOpen(true);
  };

  const handleCloseScanner = () => {
    setIsScanOpen(false);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    setSelectedFile(file);
    setScanResult(null);
    setScanError(null);
    setHasPlotted(false);
  };

  const handleRunScan = async () => {
    if (!selectedFile) return;
    const preset = CORRIDOR_PRESETS.find((c) => c.id === selectedCorridorId) || CORRIDOR_PRESETS[0];

    setIsScanning(true);
    setScanError(null);
    setHasPlotted(false);

    try {
      const result = await apiClient.inferRoadHazardImage(selectedFile, {
        lat: preset.lat,
        lng: preset.lng
      });
      setScanResult(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to run vision inference.';
      setScanError(msg);
      setScanResult(null);
    } finally {
      setIsScanning(false);
    }
  };

  const handlePlotOnMap = () => {
    if (!scanResult || scanResult.newObservations.length === 0 || hasPlotted) return;
    addObservations(scanResult.newObservations);
    setHasPlotted(true);
    if (onSelectCategory) {
      onSelectCategory('all');
    }
  };

  const categoriesWithCounts = useMemo<AIDetectionCategory[]>(() => {
    return AI_DETECTION_CATEGORIES.map((cat) => {
      const matching = activeObservations.filter((obs) => obs.type === cat.type);
      const avgConf = matching.length > 0
        ? Math.round((matching.reduce((sum, obs) => sum + obs.confidence, 0) / matching.length) * 10) / 10
        : cat.confidenceAvg;

      return {
        ...cat,
        count: matching.length,
        confidenceAvg: avgConf
      };
    });
  }, [activeObservations]);
  return (
    <div className="gov-card" style={{
      backgroundColor: 'var(--bg-surface)',
      border: '1px solid var(--border-color)',
      borderRadius: 'var(--radius-lg)',
      boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
      overflow: 'hidden'
    }}>
      {/* Header with simple AI explanation */}
      <div style={{
        padding: '14px 18px',
        borderBottom: '1px solid var(--border-color)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '10px'
      }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Sparkles size={16} style={{ color: 'var(--gov-blue)' }} />
            <h2 style={{
              fontSize: '16px',
              fontWeight: 800,
              color: 'var(--text-primary)',
              margin: 0
            }}>
              AI-Based Detection
            </h2>
            <span style={{
              fontSize: '10px',
              fontWeight: 700,
              backgroundColor: '#F5F3FF',
              color: '#7C3AED',
              padding: '2px 8px',
              borderRadius: '9999px',
              border: '1px solid #DDD6FE'
            }}>
              AI-assisted detection
            </span>
          </div>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '3px' }}>
            Onboard vehicle computer-vision and accelerometer inference models classify road anomalies in real time without manual reporting.
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
            Click any card to highlight on GIS map
          </span>
          <button
            type="button"
            onClick={handleOpenScanner}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              backgroundColor: 'var(--gov-blue)',
              color: '#FFFFFF',
              border: '1px solid var(--gov-blue)',
              borderRadius: 'var(--radius-sm)',
              padding: '5px 11px',
              fontSize: '11.5px',
              fontWeight: 700,
              cursor: 'pointer',
              transition: 'opacity 0.15s ease'
            }}
            title="Upload a road image to detect hazards using YOLOv8 Vision API"
          >
            <Camera size={13} />
            <span>Scan Road Image</span>
          </button>
        </div>
      </div>

      {/* 5 AI Detection Cards matching Section 11 */}
      <div style={{
        padding: '16px 18px',
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
        gap: '12px'
      }}>
        {categoriesWithCounts.map((cat: AIDetectionCategory) => {
          const IconComponent = iconMap[cat.icon] || Activity;
          const isSelected = activeCategory === (cat.type === 'pothole' ? 'roads' : cat.type);

          let badgeBg = '#ECFDF5';
          let badgeColor = '#059669';
          let cardBorder = 'var(--border-color)';

          if (cat.severity === 'critical') {
            badgeBg = '#FEF2F2';
            badgeColor = '#DC2626';
          } else if (cat.severity === 'high') {
            badgeBg = '#FFFBEB';
            badgeColor = '#D97706';
          } else if (cat.severity === 'medium') {
            badgeBg = '#EFF6FF';
            badgeColor = '#2563EB';
          } else {
            badgeBg = '#F1F5F9';
            badgeColor = '#475569';
          }

          return (
            <div
              key={cat.id}
              onClick={() => {
                if (onSelectCategory) {
                  onSelectCategory(cat.type === 'pothole' ? 'roads' : cat.type);
                }
              }}
              style={{
                backgroundColor: isSelected ? 'var(--bg-surface-alt)' : 'var(--bg-surface)',
                border: isSelected ? '2px solid var(--gov-blue)' : `1px solid ${cardBorder}`,
                borderRadius: 'var(--radius-md)',
                padding: '14px',
                cursor: 'pointer',
                transition: 'all 0.15s ease',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: '10px',
                boxShadow: isSelected ? '0 0 0 2px rgba(29, 78, 216, 0.15)' : 'none'
              }}
            >
              {/* Top: Icon + Severity Badge */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{
                  width: '32px',
                  height: '32px',
                  borderRadius: '6px',
                  backgroundColor: badgeBg,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}>
                  <IconComponent size={16} style={{ color: badgeColor }} />
                </div>

                <span style={{
                  fontSize: '10px',
                  fontWeight: 700,
                  backgroundColor: badgeBg,
                  color: badgeColor,
                  padding: '2px 6px',
                  borderRadius: '4px',
                  textTransform: 'uppercase'
                }}>
                  {cat.severity} Severity
                </span>
              </div>

              {/* Middle: Name & Count */}
              <div>
                <div style={{
                  fontSize: '20px',
                  fontWeight: 800,
                  color: 'var(--text-primary)',
                  letterSpacing: '-0.01em',
                  fontFamily: 'monospace'
                }}>
                  {cat.count < 10 ? `0${cat.count}` : cat.count} detected
                </div>
                <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-secondary)', marginTop: '2px' }}>
                  {cat.name}
                </div>
              </div>

              {/* Bottom: Sensor + AI label */}
              <div style={{
                paddingTop: '8px',
                borderTop: '1px solid var(--border-light)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                fontSize: '10px',
                color: 'var(--text-muted)'
              }}>
                <span>{cat.primarySensor}</span>
                <span style={{ fontWeight: 600, color: 'var(--gov-blue)' }}>
                  AI-assisted detection
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Live Road-Hazard Image Scan Drawer / Modal */}
      {isScanOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(3px)',
            zIndex: 2100,
            display: 'flex',
            justifyContent: 'flex-end'
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: '480px',
              height: '100%',
              backgroundColor: 'var(--bg-surface)',
              borderLeft: '1px solid var(--border-color)',
              boxShadow: '-12px 0 32px rgba(10, 37, 64, 0.22)',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden'
            }}
          >
            {/* Drawer Header */}
            <div
              style={{
                backgroundColor: '#0A2540',
                color: '#FFFFFF',
                padding: '16px 20px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                borderBottom: '2px solid #1D4ED8'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div
                  style={{
                    width: '34px',
                    height: '34px',
                    borderRadius: '8px',
                    backgroundColor: 'rgba(29, 78, 216, 0.35)',
                    color: '#93C5FD',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}
                >
                  <Camera size={17} />
                </div>
                <div>
                  <div style={{ fontSize: '15px', fontWeight: 800 }}>
                    Live Road-Hazard Vision Scan
                  </div>
                  <div style={{ fontSize: '11px', color: '#CBD5E1' }}>
                    YOLOv8 optical inspection via /api/observations/infer
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={handleCloseScanner}
                aria-label="Close Road-Hazard Scanner"
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#94A3B8',
                  cursor: 'pointer',
                  padding: '4px',
                  display: 'flex'
                }}
              >
                <X size={18} />
              </button>
            </div>

            {/* Drawer Body */}
            <div
              style={{
                padding: '18px 20px',
                overflowY: 'auto',
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                gap: '14px'
              }}
            >
              {IS_STATIC_PRODUCTION_MODE && (
                <div
                  style={{
                    backgroundColor: '#FFFBEB',
                    border: '1px solid #FDE68A',
                    borderRadius: 'var(--radius-sm)',
                    padding: '10px 12px',
                    color: '#92400E',
                    fontSize: '12px',
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '8px',
                    lineHeight: 1.45
                  }}
                >
                  <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: '2px', color: '#D97706' }} />
                  <div>
                    <strong>Static Preview Mode:</strong> No live <code>VITE_API_BASE_URL</code> backend is configured, so bundled road observations are active while live YOLOv8 image scanning requires connecting <code>utis-platform/backend</code> (:5000) and <code>vision-service</code> (:5001).
                  </div>
                </div>
              )}

              {/* Corridor Selector */}
              <div>
                <label
                  htmlFor="scan-corridor-select"
                  style={{
                    display: 'block',
                    fontSize: '11px',
                    fontWeight: 700,
                    color: 'var(--text-secondary)',
                    marginBottom: '5px',
                    textTransform: 'uppercase',
                    letterSpacing: '0.03em'
                  }}
                >
                  Corridor / GPS Reference
                </label>
                <select
                  id="scan-corridor-select"
                  value={selectedCorridorId}
                  onChange={(e) => setSelectedCorridorId(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '8px 10px',
                    borderRadius: 'var(--radius-sm)',
                    border: '1px solid var(--border-color)',
                    backgroundColor: 'var(--bg-surface-alt)',
                    color: 'var(--text-primary)',
                    fontSize: '12px',
                    outline: 'none'
                  }}
                >
                  {CORRIDOR_PRESETS.map((corridor) => (
                    <option key={corridor.id} value={corridor.id}>
                      {corridor.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* File Picker + Preview */}
              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleFileChange}
                  style={{ display: 'none' }}
                />

                <div
                  onClick={() => fileInputRef.current?.click()}
                  style={{
                    border: '1.5px dashed var(--border-color)',
                    borderRadius: 'var(--radius-md)',
                    backgroundColor: 'var(--bg-surface-alt)',
                    padding: previewUrl ? '10px' : '22px 16px',
                    textAlign: 'center',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: '8px'
                  }}
                >
                  {previewUrl ? (
                    <>
                      <img
                        src={previewUrl}
                        alt="Selected road surface preview"
                        style={{
                          width: '100%',
                          maxHeight: '210px',
                          objectFit: 'contain',
                          borderRadius: '6px',
                          backgroundColor: '#0F172A'
                        }}
                      />
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                        {selectedFile?.name} ({Math.round((selectedFile?.size || 0) / 1024)} KB) — Click to change image
                      </div>
                    </>
                  ) : (
                    <>
                      <Upload size={22} style={{ color: 'var(--gov-blue)' }} />
                      <div style={{ fontSize: '12.5px', fontWeight: 700, color: 'var(--text-primary)' }}>
                        Select road image to inspect
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                        Supports JPG, PNG frames from dashcams or fleet cameras
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Scan Action Button */}
              <button
                type="button"
                disabled={!selectedFile || isScanning}
                onClick={handleRunScan}
                style={{
                  width: '100%',
                  padding: '9px 14px',
                  borderRadius: 'var(--radius-sm)',
                  border: 'none',
                  backgroundColor: !selectedFile || isScanning ? '#94A3B8' : 'var(--gov-blue)',
                  color: '#FFFFFF',
                  fontSize: '12.5px',
                  fontWeight: 700,
                  cursor: !selectedFile || isScanning ? 'not-allowed' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px'
                }}
              >
                {isScanning ? (
                  <>
                    <Loader2 size={14} className="animate-spin" />
                    <span>Running YOLOv8 Inference...</span>
                  </>
                ) : (
                  <>
                    <Sparkles size={14} />
                    <span>Run Road-Hazard Detection</span>
                  </>
                )}
              </button>

              {/* Error Banner */}
              {scanError && (
                <div
                  style={{
                    backgroundColor: '#FEF2F2',
                    border: '1px solid #FECACA',
                    borderRadius: 'var(--radius-sm)',
                    padding: '10px 12px',
                    color: '#991B1B',
                    fontSize: '12px',
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '8px'
                  }}
                >
                  <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: '1px' }} />
                  <span>{scanError}</span>
                </div>
              )}

              {/* Inference Results */}
              {scanResult && (
                <div
                  style={{
                    border: '1px solid var(--border-color)',
                    borderRadius: 'var(--radius-md)',
                    backgroundColor: 'var(--bg-surface-alt)',
                    padding: '12px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <strong style={{ fontSize: '12.5px', color: 'var(--text-primary)' }}>
                      Detection Results ({scanResult.newObservations.length})
                    </strong>
                    <span
                      style={{
                        fontSize: '10px',
                        fontWeight: 700,
                        backgroundColor: '#EFF6FF',
                        color: 'var(--gov-blue)',
                        padding: '2px 6px',
                        borderRadius: '4px',
                        border: '1px solid #BFDBFE'
                      }}
                    >
                      {scanResult.model || 'road_model.pt'}
                    </span>
                  </div>

                  {scanResult.newObservations.length === 0 ? (
                    <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                      No road hazards detected above threshold (0.25) in this frame.
                    </div>
                  ) : (
                    <>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        {scanResult.newObservations.map((obs) => (
                          <div
                            key={obs.id}
                            style={{
                              backgroundColor: 'var(--bg-surface)',
                              border: '1px solid var(--border-color)',
                              borderRadius: 'var(--radius-sm)',
                              padding: '9px 10px',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '4px'
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                              <strong style={{ fontSize: '12px', color: 'var(--text-primary)' }}>
                                {obs.title}
                              </strong>
                              <span
                                style={{
                                  fontSize: '10px',
                                  fontWeight: 800,
                                  fontFamily: 'monospace',
                                  color: '#059669',
                                  backgroundColor: '#ECFDF5',
                                  padding: '1px 6px',
                                  borderRadius: '4px',
                                  border: '1px solid #A7F3D0'
                                }}
                              >
                                {obs.confidence}% conf
                              </span>
                            </div>

                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '11px', color: 'var(--text-muted)' }}>
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                <MapPin size={11} />
                                {obs.location}
                              </span>
                              <span style={{ textTransform: 'uppercase', fontWeight: 700, color: 'var(--text-secondary)' }}>
                                {obs.type} • {obs.severity}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>

                      {hasPlotted ? (
                        <div
                          style={{
                            backgroundColor: '#ECFDF5',
                            border: '1px solid #A7F3D0',
                            borderRadius: 'var(--radius-sm)',
                            padding: '8px 10px',
                            color: '#065F46',
                            fontSize: '12px',
                            fontWeight: 700,
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px'
                          }}
                        >
                          <CheckCircle2 size={15} />
                          <span>Plotted {scanResult.newObservations.length} hazard(s) to Live GIS Map & Recent Activity</span>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={handlePlotOnMap}
                          style={{
                            width: '100%',
                            padding: '8px 12px',
                            borderRadius: 'var(--radius-sm)',
                            border: '1px solid #10B981',
                            backgroundColor: '#10B981',
                            color: '#FFFFFF',
                            fontSize: '12px',
                            fontWeight: 700,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '6px'
                          }}
                        >
                          <MapPin size={14} />
                          <span>Plot {scanResult.newObservations.length} Hazard(s) on Live Map</span>
                        </button>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
