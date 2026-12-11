import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { 
  Users, 
  Search, 
  Clock, 
  IndianRupee, 
  Info, 
  MessageSquare, 
  CheckCircle2, 
  AlertCircle,
  BusFront,
  MapPin
} from 'lucide-react';

export const PassengerPortal: React.FC = () => {
  const navigate = useNavigate();
  const { routes, grievances, submitGrievance, setSelectedRouteId, t } = useApp();

  // Search & pagination state
  const [searchRoute, setSearchRoute] = useState<string>('');
  const [showAllRoutes, setShowAllRoutes] = useState<boolean>(false);
  
  // Grievance form state
  const [name, setName] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [category, setCategory] = useState<string>('Bus Delay');
  const [route, setRoute] = useState<string>('');
  const [description, setDescription] = useState<string>('');
  const [submissionSuccess, setSubmissionSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!route && routes.length > 0) {
      setRoute(routes[0].code);
    }
  }, [routes, route]);

  const query = searchRoute.trim().toLowerCase();
  const filteredRoutes = routes.filter(r => 
    r.id.toLowerCase().includes(query) ||
    r.code.toLowerCase().includes(query) || 
    r.name.toLowerCase().includes(query) ||
    (r.directions || []).some(d => d.headsign.toLowerCase().includes(query))
  );
  const visibleRoutes = showAllRoutes || query ? filteredRoutes : filteredRoutes.slice(0, 25);

  const handleViewOnMap = (routeId: string) => {
    setSelectedRouteId(routeId);
    navigate('/map');
  };

  const handleSubmitGrievance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !description) return;

    const ticket = await submitGrievance({
      name,
      email,
      category,
      route,
      description
    });

    setSubmissionSuccess(`Grievance successfully filed! Your Tracking Ticket ID is ${ticket.ticketId}.`);
    setName('');
    setEmail('');
    setDescription('');
    setTimeout(() => {
      setSubmissionSuccess(null);
    }, 6000);
  };

  return (
    <div>
      {/* Public Commuter Service Advisories */}
      <div className="gov-card" style={{ padding: '16px', marginBottom: '24px', background: 'var(--gov-blue-subtle)', borderLeft: '4px solid var(--gov-blue)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
          <Info size={18} color="var(--gov-blue)" />
          <strong style={{ fontSize: '0.95rem', color: 'var(--gov-navy)' }}>Official Citizen Transit Advisories</strong>
        </div>
        <ul style={{ listStyle: 'disc', paddingLeft: '20px', fontSize: '0.82rem', color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <li>
            <strong>Route 12 Traffic Advisory:</strong> Commuters traveling along the Shivaji Nagar corridor are advised to board <strong>Route 146</strong> to bypass Sancheti Chowk congestion and save 14 minutes.
          </li>
          <li>
            <strong>Zero Emission Corridor:</strong> 100% of Route 12 and 146 fleet operates on zero-emission electric battery technology under FAME-II Smart Mobility.
          </li>
          <li>
            <strong>Student & Senior Citizen Passes:</strong> Digital verification counter active at Shivaji Nagar Central Terminus.
          </li>
        </ul>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: '24px', marginBottom: '24px' }}>
        {/* Real-time PMPML Route Directory & Lookup */}
        <div className="gov-card">
          <div className="card-header">
            <div className="card-title">
              <BusFront size={18} color="var(--gov-blue)" />
              <span>PMPML Transit Route Directory ({filteredRoutes.length} routes)</span>
            </div>
          </div>
          <div className="card-body">
            <div className="search-container" style={{ maxWidth: '100%', marginBottom: '16px' }}>
              <Search size={16} color="var(--text-muted)" />
              <input 
                type="text" 
                className="search-input" 
                placeholder="Search route number, corridor, or headsign..." 
                value={searchRoute}
                onChange={e => setSearchRoute(e.target.value)}
              />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', maxHeight: '460px', overflowY: 'auto' }}>
              {visibleRoutes.map(item => {
                const dirs = item.directions || [];
                return (
                  <div 
                    key={item.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '12px',
                      padding: '12px 14px',
                      border: '1px solid var(--border-light)',
                      borderRadius: 'var(--radius-md)',
                      background: 'var(--bg-surface-alt)'
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '3px', flexWrap: 'wrap' }}>
                        <span style={{ fontWeight: 800, color: 'var(--gov-navy)', fontSize: '0.95rem' }}>
                          Route {item.code}
                        </span>
                        <span className="badge badge-ontime">
                          {item.routeTypeLabel || 'Bus'} • {item.agencyId || 'PMPML'}
                        </span>
                        {dirs.length > 0 && (
                          <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--gov-blue)' }}>
                            {dirs.length} {dirs.length === 1 ? 'direction' : 'directions'}
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                        {item.name}
                      </div>
                      {dirs.length > 0 && (
                        <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: '3px' }}>
                          {dirs.map(d => `Dir ${d.directionId}: ${d.headsign}`).join(' • ')}
                        </div>
                      )}
                    </div>

                    <div style={{ textAlign: 'right', flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '6px' }}>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', fontWeight: 700 }}>
                        {item.distanceKm > 0 ? `${item.distanceKm} km` : ''}
                      </div>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => handleViewOnMap(item.id)}
                      >
                        <MapPin size={13} color="var(--gov-blue)" />
                        <span>View Map</span>
                      </button>
                    </div>
                  </div>
                );
              })}

              {!query && filteredRoutes.length > 25 && (
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => setShowAllRoutes(prev => !prev)}
                  style={{ alignSelf: 'center', marginTop: '4px' }}
                >
                  {showAllRoutes ? 'Show fewer routes' : `Show all ${filteredRoutes.length} PMPML routes`}
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Citizen Grievance & Feedback Form */}
        <div className="gov-card">
          <div className="card-header">
            <div className="card-title">
              <MessageSquare size={18} color="var(--gov-saffron)" />
              <span>Public Grievance Redressal Portal</span>
            </div>
          </div>
          <div className="card-body">
            {submissionSuccess && (
              <div style={{
                background: '#ECFDF5',
                border: '1px solid #6EE7B7',
                color: '#065F46',
                padding: '10px 14px',
                borderRadius: 'var(--radius-md)',
                fontSize: '0.82rem',
                marginBottom: '14px',
                display: 'flex',
                alignItems: 'center',
                gap: '8px'
              }}>
                <CheckCircle2 size={16} />
                <span>{submissionSuccess}</span>
              </div>
            )}

            <form onSubmit={handleSubmitGrievance}>
              <div className="form-group">
                <label className="form-label">Full Name *</label>
                <input 
                  type="text" 
                  className="form-input" 
                  required 
                  value={name} 
                  onChange={e => setName(e.target.value)}
                  placeholder="e.g. Ramesh Kulkarni"
                />
              </div>

              <div className="form-group">
                <label className="form-label">Email or Mobile Number</label>
                <input 
                  type="text" 
                  className="form-input" 
                  value={email} 
                  onChange={e => setEmail(e.target.value)}
                  placeholder="e.g. ramesh.k@example.com"
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div className="form-group">
                  <label className="form-label">Category</label>
                  <select 
                    className="form-select" 
                    value={category} 
                    onChange={e => setCategory(e.target.value)}
                  >
                    <option value="Bus Delay">Corridor Delay</option>
                    <option value="Overcrowding">Severe Overcrowding</option>
                    <option value="Driver Behavior">Driver / Staff Behavior</option>
                    <option value="Cleanliness">Cleanliness & AC</option>
                    <option value="Route Suggestion">Route Suggestion</option>
                  </select>
                </div>

                <div className="form-group">
                  <label className="form-label">Route</label>
                  <select 
                    className="form-select" 
                    value={route} 
                    onChange={e => setRoute(e.target.value)}
                  >
                    {routes.map(r => (
                      <option key={r.id} value={r.code}>
                        Route {r.code} ({r.name})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="form-group">
                <label className="form-label">Detailed Grievance Description *</label>
                <textarea 
                  className="form-textarea" 
                  rows={3} 
                  required 
                  value={description} 
                  onChange={e => setDescription(e.target.value)}
                  placeholder="Describe location, time, and issue..."
                />
              </div>

              <button type="submit" className="btn btn-navy" style={{ width: '100%' }}>
                Submit Grievance & Generate Tracking ID
              </button>
            </form>
          </div>
        </div>
      </div>

      {/* Submitted Grievance Status Tracker */}
      <div className="gov-card">
        <div className="card-header">
          <div className="card-title">
            <CheckCircle2 size={18} color="var(--status-ontime)" />
            <span>Recent Public Grievance Audit Logs</span>
          </div>
        </div>
        <div className="table-responsive">
          <table className="gov-table">
            <thead>
              <tr>
                <th>Ticket ID</th>
                <th>Complainant</th>
                <th>Category</th>
                <th>Route</th>
                <th>Description</th>
                <th>Filed Timestamp</th>
                <th>Resolution Status</th>
              </tr>
            </thead>
            <tbody>
              {grievances.map(g => (
                <tr key={g.ticketId}>
                  <td><strong>{g.ticketId}</strong></td>
                  <td>{g.name}</td>
                  <td>{g.category}</td>
                  <td>Route {g.route}</td>
                  <td style={{ maxWidth: '280px', fontSize: '0.78rem' }}>{g.description}</td>
                  <td style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{g.timestamp}</td>
                  <td>
                    <span className={`badge ${g.status === 'Resolved' ? 'badge-ontime' : 'badge-warning'}`}>
                      {g.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
