import { useState, useEffect, useMemo } from "react";
import { useStore } from "@nanostores/react";
import {
  ChevronDownIcon,
  ChevronRightIcon,
  PlusIcon,
  MagnifyingGlassIcon,
  XMarkIcon,
  WrenchScrewdriverIcon,
  DocumentTextIcon,
  CodeBracketIcon,
  Squares2X2Icon,
} from "@heroicons/react/24/outline";
import { $userSelectableTools } from "@/stores/toolsStore";
import { toJSONSchema } from "zod";
import SchemaVisor from "@/components/LeftSidebar/AgentsList/SchemaVisor/SchemaVisor";
import {
  CATEGORY_ORDER,
  CATEGORY_LABELS,
  CATEGORY_ICONS,
  getToolCategory,
  summarize,
  matchesQuery,
} from "./toolCategories";
import styles from "./Tools.module.css";

function Tools() {
  const [expandedTools, setExpandedTools] = useState({});
  const [toolSchemas, setToolSchemas] = useState({});
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");

  // Get tools data from the store (excludes system agent tools)
  const tools = useStore($userSelectableTools);

  // Convert schemas when tools change
  useEffect(() => {
    const convertSchemas = () => {
      const schemas = {};
      tools.forEach(tool => {
        if (tool.inputSchema) {
          try {
            const schemaParsed = tool.inputSchema ? toJSONSchema(tool.inputSchema) : null;
            schemas[tool.id] = schemaParsed;
          } catch (error) {
            console.error(`Error parsing schema for tool ${tool.id}:`, error);
            schemas[tool.id] = null;
          }
        }
      });
      setToolSchemas(schemas);
    };
    
    convertSchemas();
  }, [tools]);
  const entries = useMemo(
    () =>
      tools.map((tool) => {
        const summary = summarize(tool.description);
        return { tool, summary, category: getToolCategory(tool) };
      }),
    [tools]
  );

  const categoryCounts = useMemo(() => {
    const counts = {};
    entries.forEach((e) => {
      counts[e.category] = (counts[e.category] || 0) + 1;
    });
    return counts;
  }, [entries]);

  const visible = useMemo(
    () =>
      entries.filter(
        (e) =>
          (category === "all" || e.category === category) &&
          matchesQuery(e.tool, e.summary, query)
      ),
    [entries, category, query]
  );

  const groups = useMemo(
    () =>
      CATEGORY_ORDER.map((key) => ({
        key,
        items: visible.filter((e) => e.category === key),
      })).filter((g) => g.items.length > 0),
    [visible]
  );

  const clearFilters = () => {
    setQuery("");
    setCategory("all");
  };

  const toggleTool = (toolId) => {
    setExpandedTools((prev) => ({
      ...prev,
      [toolId]: !prev[toolId],
    }));
  };

  // Note: Create/Edit/Delete functionality removed as tools are now managed by the store

  return (
    <div className={styles.toolsContainer}>
      {/* Create Tool Button - Hidden for now */}
      <div className={styles.createToolSection}>
        <button
          className={styles.createToolButton}
          onClick={() => {}}
          disabled
          title="Available soon"
        >
          <PlusIcon className={styles.plusIcon} />
          Create New Tool
        </button>
      </div>


      {/* Tools List */}
      <div className={styles.section}>
        <h3 className={`${styles.sectionTitle} ${styles.sectionTitleWithIcon}`}>
          <span className={styles.titleIcon}>
            <WrenchScrewdriverIcon className={styles.titleIconSvg} aria-hidden />
          </span>
          Existing Tools
        </h3>
        <p className={styles.sectionDescription}>
          What your agents can do in Penpot. Search by name or by what you want
          to do, or pick a category.
        </p>

        <div className={styles.searchBox}>
          <MagnifyingGlassIcon className={styles.searchIcon} aria-hidden />
          <input
            type="search"
            className={styles.searchInput}
            placeholder="Search tools, e.g. rectangle, layout, icon"
            aria-label="Search tools"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && (
            <button
              type="button"
              className={styles.searchClear}
              onClick={() => setQuery("")}
              aria-label="Clear search"
            >
              <XMarkIcon className={styles.searchClearIcon} />
            </button>
          )}
        </div>

        <div className={styles.chips} role="group" aria-label="Filter by category">
          <button
            type="button"
            className={`${styles.chip} ${category === "all" ? styles.chipActive : ""}`}
            aria-pressed={category === "all"}
            onClick={() => setCategory("all")}
          >
            <Squares2X2Icon className={styles.chipIcon} aria-hidden />
            All <span className={styles.chipCount}>{entries.length}</span>
          </button>
          {CATEGORY_ORDER.filter((key) => categoryCounts[key]).map((key) => {
            const CatIcon = CATEGORY_ICONS[key];
            return (
            <button
              key={key}
              type="button"
              className={`${styles.chip} ${category === key ? styles.chipActive : ""}`}
              aria-pressed={category === key}
              onClick={() => setCategory(category === key ? "all" : key)}
            >
              <CatIcon className={styles.chipIcon} aria-hidden />
              {CATEGORY_LABELS[key]}{" "}
              <span className={styles.chipCount}>{categoryCounts[key]}</span>
            </button>
            );
          })}
        </div>

        <p className={styles.resultCount} role="status" aria-live="polite">
          {visible.length === entries.length
            ? `${entries.length} tools`
            : `${visible.length} of ${entries.length} tools`}
        </p>

        {tools.length === 0 ? (
          <div className={styles.emptyState}>
            <p>No tools available. Tools will be loaded from the store.</p>
          </div>
        ) : visible.length === 0 ? (
          <div className={styles.emptyState}>
            <p>No tool matches "{query.trim()}"{category !== "all" ? ` in ${CATEGORY_LABELS[category]}` : ""}.</p>
            <button type="button" className={styles.resetButton} onClick={clearFilters}>
              Clear search and filters
            </button>
          </div>
        ) : (
          <div className={styles.groups}>
            {groups.map(({ key, items }) => {
              const GroupIcon = CATEGORY_ICONS[key];
              return (
              <section key={key} className={styles.group} aria-labelledby={`tools-group-${key}`}>
                <h4 className={styles.groupTitle} id={`tools-group-${key}`}>
                  <GroupIcon className={styles.groupIcon} aria-hidden />
                  {CATEGORY_LABELS[key]}
                  <span className={styles.groupCount}>{items.length}</span>
                </h4>
                <div className={styles.toolsList}>
                  {items.map(({ tool, summary }) => {
                    const open = !!expandedTools[tool.id];
                    return (
                      <div key={tool.id} className={styles.toolItem}>
                        <button
                          type="button"
                          className={styles.toolHeaderButton}
                          onClick={() => toggleTool(tool.id)}
                          aria-expanded={open}
                        >
                          <span className={styles.toolIcon}>
                            <GroupIcon className={styles.toolIconSvg} aria-hidden />
                          </span>
                          <div className={styles.toolInfo}>
                            <div className={styles.toolNameRow}>
                              <span className={styles.toolName}>{tool.name}</span>
                              <span className={styles.toolTechnicalName}>{tool.id}</span>
                            </div>
                            {summary && (
                              <span className={styles.toolSummary}>{summary}</span>
                            )}
                          </div>
                          {open ? (
                            <ChevronDownIcon className={styles.chevronIcon} />
                          ) : (
                            <ChevronRightIcon className={styles.chevronIcon} />
                          )}
                        </button>

                        {open && (
                          <div className={styles.toolContent}>
                            <div className={styles.toolDescription}>
                              <strong className={styles.fieldTitle}>
                                <DocumentTextIcon className={styles.fieldIcon} aria-hidden /> Description
                              </strong>
                            </div>
                            <div className={styles.toolDescriptionText}>
                              {tool.description}
                            </div>
                            {tool.inputSchema && (
                              <div className={styles.toolCode}>
                                <strong className={styles.fieldTitle}>
                                  <CodeBracketIcon className={styles.fieldIcon} aria-hidden /> Input schema
                                </strong>
                                <SchemaVisor schema={toolSchemas[tool.id]} />
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export default Tools;
